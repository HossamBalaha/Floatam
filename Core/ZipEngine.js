// ZipEngine.js — the dependency-free ZIP engine, fully implemented in JavaScript.
// REAL archive creation and extraction with zero libraries and zero native codecs: the compressor is an
// LZ77 matcher with fixed-Huffman coding (RFC 1951), the decompressor is a complete puff-style inflater
// (stored, fixed and dynamic blocks), and CRC-32 is verified on extraction so corrupted archives fail
// loudly instead of silently. ZIP64 is read AND written (the 64-bit end record, its locator and the
// per-entry extended-information extra fields), so archives past 4 GB or 65,535 entries work natively,
// and the exotic ZIP methods decode in-house as pure JavaScript: BZIP2 (method 12), LZMA (method 14)
// and Zstandard (method 93 — decode only; the writer stores or deflates). Every current browser runs
// this engine, old and headless included.

// Wrap the module in an IIFE (with the namespace bootstrap so standalone loads never throw).
(function () {
  // Ensure the shared namespace exists even when this file loads first.
  window.Floatam = window.Floatam || {};
  // Hold the module object for this file.
  const Zip = {};

  // The maximum size a classic (non-ZIP64) archive can address.
  const MaxClassicSize = 0xffffffff;

  // The deflate window size (32 KB, per RFC 1951).
  const WindowSize = 32768;

  // The minimum match length.
  const MinMatch = 3;

  // The maximum match length.
  const MaxMatch = 258;

  // How many hash-chain candidates the matcher tries before giving up (speed vs. ratio).
  const MaxChainDepth = 48;

  // Build the CRC-32 lookup table once (the IEEE polynomial, reflected form).
  const CrcTable = (() => {
    // Start from an empty table.
    const table = new Uint32Array(256);
    // Fill every table slot.
    for (let i = 0; i < 256; i++) {
      // Seed the slot with its index.
      let value = i;
      // Run the eight shift steps.
      for (let bit = 0; bit < 8; bit++) {
        // Apply the polynomial when the low bit is set.
        value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
      }
      // Store the finished slot.
      table[i] = value >>> 0;
    }
    // Return the completed table.
    return table;
  })();

  // Compute the CRC-32 checksum of a byte array.
  Zip.Crc32 = function (bytes) {
    // Start from the inverted zero state.
    let crc = 0xffffffff;
    // Process every byte.
    for (let i = 0; i < bytes.length; i++) {
      // Fold the byte in through the table.
      crc = (crc >>> 8) ^ CrcTable[(crc ^ bytes[i]) & 0xff];
    }
    // Invert the state for the final value.
    return (crc ^ 0xffffffff) >>> 0;
  };

  // The engine is pure JavaScript, so deflate is always available.
  Zip.SupportsDeflate = function () {
    // Always true by design.
    return true;
  };

  // ------------------------------------------------------------------
  // The bit writer: deflate packs bits LSB-first within each byte.
  // ------------------------------------------------------------------

  // A growable bit-level output stream.
  function BitWriter() {
    // The output byte buffer (grows as needed).
    let buffer = new Uint8Array(1024);
    // The number of bytes used.
    let size = 0;
    // The pending bit accumulator.
    let bitBuffer = 0;
    // How many bits are pending in the accumulator.
    let bitCount = 0;

    // Ensure the buffer can take one more byte.
    function EnsureCapacity() {
      // Grow when full.
      if (size >= buffer.length) {
        // Allocate double.
        const grown = new Uint8Array(buffer.length * 2);
        // Copy the used region.
        grown.set(buffer.subarray(0, size));
        // Swap it in.
        buffer = grown;
      }
    }

    // Append count bits of value (LSB-first; the raw deflate convention).
    function WriteBits(value, count) {
      // Queue the bits.
      bitBuffer |= (value << bitCount);
      // Count them.
      bitCount += count;
      // Flush whole bytes while available.
      while (bitCount >= 8) {
        // Ensure room.
        EnsureCapacity();
        // Store the low byte.
        buffer[size] = bitBuffer & 0xff;
        // Advance.
        size += 1;
        // Shift the consumed byte out.
        bitBuffer >>>= 8;
        // Recount.
        bitCount -= 8;
      }
    }

    // Append a Huffman code: the code's bits are written MOST-significant first, so they are reversed.
    function WriteCode(codeValue, codeLength) {
      // Reverse the code's bits into the LSB-first stream.
      let reversed = 0;
      // Walk the code's bits.
      for (let i = 0; i < codeLength; i++) {
        // Take bit i from the left.
        reversed |= ((codeValue >>> (codeLength - 1 - i)) & 1) << i;
      }
      // Write the reversed code.
      WriteBits(reversed, codeLength);
    }

    // Flush any remaining bits, zero-padded, and return the finished byte array.
    function Finish() {
      // Pad the final partial byte.
      if (bitCount > 0) {
        // Ensure room.
        EnsureCapacity();
        // Store the padded byte.
        buffer[size] = bitBuffer & 0xff;
        // Advance.
        size += 1;
        // Reset the accumulator.
        bitBuffer = 0;
        // Reset the count.
        bitCount = 0;
      }
      // Return the used region.
      return buffer.subarray(0, size);
    }

    // Expose the writer.
    return { WriteBits, WriteCode, Finish };
  }

  // The base lengths for the length codes 257..285 (RFC 1951, section 3.2.5).
  const LengthBases = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];

  // The extra bits carried by each length code.
  const LengthExtras = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];

  // The base distances for the distance codes 0..29.
  const DistanceBases = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];

  // The extra bits carried by each distance code.
  const DistanceExtras = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

  // Map a match length (3..258) to its fixed-Huffman length code and extra bits.
  function LengthCode(matchLength) {
    // Walk from the longest code down.
    for (let code = 28; code >= 0; code--) {
      // Check the base.
      if (matchLength >= LengthBases[code]) {
        // Compute the extra bits value.
        const extraValue = matchLength - LengthBases[code];
        // Return the triple.
        return { Code: 257 + code, ExtraBits: LengthExtras[code], ExtraValue: extraValue };
      }
    }
    // Unreachable for valid lengths.
    return { Code: 257, ExtraBits: 0, ExtraValue: 0 };
  }

  // Map a match distance (1..32768) to its distance code and extra bits.
  function DistanceCode(matchDistance) {
    // Walk from the farthest code down.
    for (let code = 29; code >= 0; code--) {
      // Check the base.
      if (matchDistance >= DistanceBases[code]) {
        // Compute the extra bits value.
        const extraValue = matchDistance - DistanceBases[code];
        // Return the triple.
        return { Code: code, ExtraBits: DistanceExtras[code], ExtraValue: extraValue };
      }
    }
    // Unreachable for valid distances.
    return { Code: 0, ExtraBits: 0, ExtraValue: 0 };
  }

  // Write one literal byte with its fixed-Huffman code.
  function WriteLiteral(writer, literal) {
    // Codes 0..143 use 8 bits starting at 0x30.
    if (literal <= 143) {
      // Write the 8-bit code.
      writer.WriteCode(0x30 + literal, 8);
    } else {
      // Codes 144..255 use 9 bits starting at 0x190.
      writer.WriteCode(0x190 + (literal - 144), 9);
    }
  }

  // Write one length/distance match pair with fixed-Huffman codes.
  function WriteMatch(writer, matchLength, matchDistance) {
    // Resolve the length code.
    const lengthInfo = LengthCode(matchLength);
    // Codes 256..279 use 7 bits.
    if (lengthInfo.Code <= 279) {
      // Write the 7-bit code.
      writer.WriteCode(lengthInfo.Code - 256, 7);
    } else {
      // Codes 280..287 use 8 bits starting at 0xC0.
      writer.WriteCode(0xC0 + (lengthInfo.Code - 280), 8);
    }
    // Write the length extra bits.
    if (lengthInfo.ExtraBits > 0) {
      // Append them.
      writer.WriteBits(lengthInfo.ExtraValue, lengthInfo.ExtraBits);
    }
    // Resolve the distance code (5-bit fixed codes 0..31; 30 and 31 never occur).
    const distanceInfo = DistanceCode(matchDistance);
    // Write the 5-bit distance code.
    writer.WriteCode(distanceInfo.Code, 5);
    // Write the distance extra bits.
    if (distanceInfo.ExtraBits > 0) {
      // Append them.
      writer.WriteBits(distanceInfo.ExtraValue, distanceInfo.ExtraBits);
    }
  }

  // Compress bytes into a raw deflate stream: a single fixed-Huffman block with greedy LZ77 matching.
  function DeflateRaw(input) {
    // Create the bit writer.
    const writer = BitWriter();
    // The literal/length/distance output plan is emitted inline while scanning.
    // Build the hash table over 3-byte prefixes: head holds the most recent position per hash, prev chains backwards.
    const hashMask = (1 << 15) - 1;
    // The most recent position for each hash.
    const head = new Int32Array(1 << 15).fill(-1);
    // The previous position with the same hash (a chain link per input position).
    const prev = new Int32Array(Math.max(1, input.length)).fill(-1);
    // Hash three bytes into 15 bits.
    function Hash(position) {
      // Combine the three bytes.
      return ((input[position] << 10) ^ (input[position + 1] << 5) ^ input[position + 2]) & hashMask;
    }
    // Find the longest match at the position; returns { Length, Distance } or null.
    function FindMatch(position) {
      // Refuse matches that would run past the input end.
      const maxLength = Math.min(MaxMatch, input.length - position);
      // Refuse too-short matches.
      if (maxLength < MinMatch) {
        // No match possible.
        return null;
      }
      // Read the hash.
      const hashValue = Hash(position);
      // Walk the chain.
      let candidate = head[hashValue];
      // Track the best match.
      let bestLength = 0;
      // Track its distance.
      let bestDistance = 0;
      // Try up to the chain depth.
      let depth = 0;
      // Walk the chain.
      while (candidate !== -1 && depth < MaxChainDepth) {
        // Stop when the candidate leaves the 32 KB window.
        if (position - candidate > WindowSize) {
          // Chain too old.
          break;
        }
        // Compare the candidate byte-by-byte.
        let matchLength = 0;
        // Compare up to the maximum.
        while (matchLength < maxLength && input[candidate + matchLength] === input[position + matchLength]) {
          // Advance.
          matchLength += 1;
        }
        // Keep the best.
        if (matchLength > bestLength) {
          // Record it.
          bestLength = matchLength;
          // Record the distance.
          bestDistance = position - candidate;
          // Stop at the maximum possible.
          if (bestLength >= maxLength) {
            // Perfect match.
            break;
          }
        }
        // Follow the chain backwards.
        candidate = prev[candidate];
        // Count the try.
        depth += 1;
      }
      // Return the match only when it clears the minimum.
      return (bestLength >= MinMatch) ? { Length: bestLength, Distance: bestDistance } : null;
    }
    // Emit the single final fixed-Huffman block header: BFINAL=1, BTYPE=01.
    writer.WriteBits(1, 1);
    // The fixed block type.
    writer.WriteBits(1, 2);
    // Scan the input.
    let position = 0;
    // The main loop.
    while (position < input.length) {
      // Look for a match at the current position.
      const match = FindMatch(position);
      // Decide between a match and a literal.
      if (match) {
        // Emit the length/distance pair.
        WriteMatch(writer, match.Length, match.Distance);
        // Insert every covered position into the hash chains.
        for (let covered = 0; covered < match.Length; covered++) {
          // The covered position.
          const insertPosition = position + covered;
          // Hash it when a full prefix fits.
          if (insertPosition + 2 < input.length) {
            // Compute the hash.
            const hashValue = Hash(insertPosition);
            // Link the previous head.
            prev[insertPosition] = head[hashValue];
            // Become the new head.
            head[hashValue] = insertPosition;
          }
        }
        // Advance past the match.
        position += match.Length;
      } else {
        // Emit the literal.
        WriteLiteral(writer, input[position]);
        // Insert the position into the chains when a full prefix fits.
        if (position + 2 < input.length) {
          // Compute the hash.
          const hashValue = Hash(position);
          // Link the previous head.
          prev[position] = head[hashValue];
          // Become the new head.
          head[hashValue] = position;
        }
        // Advance one byte.
        position += 1;
      }
    }
    // Emit the end-of-block code (256, the 7-bit code 0).
    writer.WriteCode(0, 7);
    // Return the finished stream.
    return writer.Finish();
  }

  // ------------------------------------------------------------------
  // The bit reader and the puff-style inflater.
  // ------------------------------------------------------------------

  // A bit-level input stream over a byte array (LSB-first).
  function BitReader(bytes) {
    // The source.
    const source = bytes;
    // The byte cursor.
    let bytePosition = 0;
    // The pending bit accumulator.
    let bitBuffer = 0;
    // The pending bit count.
    let bitCount = 0;

    // Read count bits LSB-first.
    function ReadBits(count) {
      // Top up the accumulator until it holds enough bits.
      while (bitCount < count) {
        // Guard against running past the end.
        if (bytePosition >= source.length) {
          // A truncated stream is corruption.
          throw new Error("Unexpected end of the deflate stream");
        }
        // Queue the next byte.
        bitBuffer |= source[bytePosition] << bitCount;
        // Advance.
        bytePosition += 1;
        // Count the byte's bits.
        bitCount += 8;
      }
      // Extract the requested low bits.
      const value = bitBuffer & ((1 << count) - 1);
      // Shift them out.
      bitBuffer >>>= count;
      // Recount.
      bitCount -= count;
      // Return the value.
      return value;
    }

    // Align the cursor to the next byte boundary (used by stored blocks).
    function AlignToByte() {
      // Drop the partial bits.
      bitBuffer = 0;
      // Reset the count.
      bitCount = 0;
    }

    // Report the byte cursor (used by stored blocks).
    function Position() {
      // Expose it.
      return bytePosition;
    }

    // Skip to an absolute byte position (used by stored blocks after alignment).
    function Seek(target) {
      // Set the cursor.
      bytePosition = target;
      // Reset the accumulator.
      bitBuffer = 0;
      // Reset the count.
      bitCount = 0;
    }

    // Expose the reader (Position and Seek stay private — nothing calls them).
    return { ReadBits, AlignToByte };
  }

  // Decode one Huffman symbol using the puff algorithm (canonical codes from code lengths).
  function MakeDecoder(codeLengths) {
    // Count codes per length.
    const counts = new Int32Array(16);
    // Tally.
    for (const length of codeLengths) {
      // Count it.
      counts[length] += 1;
    }
    // Length zero means unused.
    counts[0] = 0;
    // Sort symbols by length then value.
    const offsets = new Int32Array(16);
    // Build the offsets.
    for (let length = 1; length < 15; length++) {
      // Accumulate.
      offsets[length + 1] = offsets[length] + counts[length];
    }
    // The symbol table sorted by code.
    const symbols = new Int32Array(codeLengths.length);
    // Place every symbol.
    for (let symbol = 0; symbol < codeLengths.length; symbol++) {
      // Place it when used.
      if (codeLengths[symbol] !== 0) {
        // Put it at its slot.
        symbols[offsets[codeLengths[symbol]]] = symbol;
        // Advance the offset.
        offsets[codeLengths[symbol]] += 1;
      }
    }
    // The decode function walking the canonical code space.
    return function Decode(reader) {
      // Start at the root.
      let code = 0;
      // The first code of the current length.
      let first = 0;
      // The symbol index base.
      let index = 0;
      // Walk lengths 1..15.
      for (let length = 1; length <= 15; length++) {
        // Read one bit.
        code |= reader.ReadBits(1);
      // The count of codes at this length.
        const count = counts[length];
        // Check whether the code lands inside this length's range.
        if (code - first < count) {
          // Return the symbol.
          return symbols[index + (code - first)];
        }
        // Advance the symbol base.
        index += count;
        // Shift the code space up.
        first = (first + count) << 1;
        // Shift the code up.
        code <<= 1;
      }
      // No code matched: corruption.
      throw new Error("Invalid Huffman code in the deflate stream");
    };
  }

  // Decompress a raw deflate stream (a complete puff-style inflater).
  function InflateRaw(input) {
    // Create the reader.
    const reader = BitReader(input);
    // The output grows as a list of chunks to avoid reallocation churn.
    const outputChunks = [];
    // The current chunk.
    let chunk = new Uint8Array(65536);
    // The write cursor inside the chunk.
    let chunkLength = 0;
    // The total output length.
    let totalLength = 0;

    // Append one byte to the output.
    function PushByte(byteValue) {
      // Grow when the chunk is full.
      if (chunkLength >= chunk.length) {
        // Stash the full chunk.
        outputChunks.push(chunk);
        // Start a fresh one.
        chunk = new Uint8Array(65536);
        // Reset the cursor.
        chunkLength = 0;
      }
      // Store the byte.
      chunk[chunkLength] = byteValue;
      // Advance.
      chunkLength += 1;
      // Count it.
      totalLength += 1;
    }

    // Read one byte previously written (for back-references, up to 32 KB back).
    function ByteAt(distanceBack) {
      // Resolve the absolute index.
      const absoluteIndex = totalLength - distanceBack;
      // Guard an invalid distance.
      if (absoluteIndex < 0) {
        // Corruption.
        throw new Error("Invalid back-reference distance in the deflate stream");
      }
      // Walk the chunks to find the byte.
      let remaining = absoluteIndex;
      // Check the current chunk first.
      if (remaining >= totalLength - chunkLength) {
        // It lives in the current chunk.
        return chunk[remaining - (totalLength - chunkLength)];
      }
      // Walk the earlier chunks from the start (the absolute index counts from the stream start).
      for (let i = 0; i < outputChunks.length; i++) {
        // The chunk under consideration.
        const earlierChunk = outputChunks[i];
        // Check whether the index falls inside it.
        if (remaining < earlierChunk.length) {
          // Found it.
          return earlierChunk[remaining];
        }
        // Subtract this chunk's span.
        remaining -= earlierChunk.length;
      }
      // Unreachable when the guards hold.
      throw new Error("Back-reference before the start of the stream");
    }

    // Copy a stored block straight through.
    function InflateStored() {
      // Align to the byte boundary.
      reader.AlignToByte();
      // Read the length.
      const length = reader.ReadBits(16);
      // Read the one's-complement check.
      const inverseLength = reader.ReadBits(16);
      // Verify the check.
      if ((length ^ 0xffff) !== inverseLength) {
        // Corruption.
        throw new Error("Stored-block length check failed");
      }
      // Copy the bytes.
      for (let i = 0; i < length; i++) {
        // Push each one.
        PushByte(reader.ReadBits(8));
      }
    }

    // Decode a compressed block with the given literal/length and distance decoders.
    function InflateCompressed(decodeLiteral, decodeDistance) {
      // Loop until the end-of-block symbol.
      for (;;) {
        // Decode the next symbol.
        const symbol = decodeLiteral(reader);
        // A literal byte.
        if (symbol < 256) {
          // Push it.
          PushByte(symbol);
          // Continue.
          continue;
        }
        // The end-of-block symbol.
        if (symbol === 256) {
          // Done with this block.
          return;
        }
        // A length/distance pair: map the symbol to its base and extras.
        const lengthIndex = symbol - 257;
        // Guard invalid symbols.
        if (lengthIndex < 0 || lengthIndex >= LengthBases.length) {
          // Corruption.
          throw new Error("Invalid length symbol in the deflate stream");
        }
        // The base length.
        let matchLength = LengthBases[lengthIndex];
        // The extra bits.
        const lengthExtra = LengthExtras[lengthIndex];
        // Apply them.
        if (lengthExtra > 0) {
          // Read and add.
          matchLength += reader.ReadBits(lengthExtra);
        }
        // Decode the distance symbol.
        const distanceSymbol = decodeDistance(reader);
        // Guard invalid symbols.
        if (distanceSymbol < 0 || distanceSymbol >= DistanceBases.length) {
          // Corruption.
          throw new Error("Invalid distance symbol in the deflate stream");
        }
        // The base distance.
        let matchDistance = DistanceBases[distanceSymbol];
      // The extra bits.
        const distanceExtra = DistanceExtras[distanceSymbol];
        // Apply them.
        if (distanceExtra > 0) {
          // Read and add.
          matchDistance += reader.ReadBits(distanceExtra);
        }
        // Copy the match byte-by-byte (overlaps are legal and repeat).
        for (let i = 0; i < matchLength; i++) {
          // Read the back-referenced byte.
          const copiedByte = ByteAt(matchDistance);
          // Push it.
          PushByte(copiedByte);
        }
      }
    }

    // Build the fixed literal/length code lengths once.
    const FixedLiteralLengths = (() => {
      // 288 symbols.
      const lengths = new Uint8Array(288);
      // Fill the ranges.
      for (let symbol = 0; symbol <= 143; symbol++) lengths[symbol] = 8;
      // The 9-bit range.
      for (let symbol = 144; symbol <= 255; symbol++) lengths[symbol] = 9;
      // The 7-bit range.
      for (let symbol = 256; symbol <= 279; symbol++) lengths[symbol] = 7;
      // The 8-bit range.
      for (let symbol = 280; symbol <= 287; symbol++) lengths[symbol] = 8;
      // Return them.
      return lengths;
    })();

    // The fixed distance code lengths (32 symbols at 5 bits).
    const FixedDistanceLengths = new Uint8Array(32).fill(5);

    // Build the fixed decoders once.
    const FixedLiteralDecoder = MakeDecoder(FixedLiteralLengths);
    // The fixed distance decoder.
    const FixedDistanceDecoder = MakeDecoder(FixedDistanceLengths);

    // Read a dynamic block's code-length table and build its two decoders.
    function ReadDynamicDecoders() {
      // The number of literal/length codes.
      const hlit = reader.ReadBits(5) + 257;
      // The number of distance codes.
      const hdist = reader.ReadBits(5) + 1;
      // The number of code-length codes.
      const hclen = reader.ReadBits(4) + 4;
      // The code-length code order (RFC 1951).
      const codeLengthOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      // Read the code-length code lengths.
      const codeLengthLengths = new Uint8Array(19);
      // Fill them in the order.
      for (let i = 0; i < hclen; i++) {
        // Read three bits per code.
        codeLengthLengths[codeLengthOrder[i]] = reader.ReadBits(3);
      }
      // Build the code-length decoder.
      const decodeCodeLength = MakeDecoder(codeLengthLengths);
      // Decode the combined literal/length + distance code lengths.
      const combinedLengths = new Uint8Array(hlit + hdist);
      // The fill cursor.
      let cursor = 0;
      // Decode until the table is full.
      while (cursor < hlit + hdist) {
        // Decode the next code-length symbol.
        const symbol = decodeCodeLength(reader);
        // A literal length 0..15.
        if (symbol < 16) {
          // Store it.
          combinedLengths[cursor] = symbol;
          // Advance.
          cursor += 1;
        } else if (symbol === 16) {
          // Copy the previous length 3..6 times.
          const repeatCount = reader.ReadBits(2) + 3;
          // Guard an empty history.
          if (cursor === 0) {
            // Corruption.
            throw new Error("Invalid repeat at the start of the code-length table");
          }
          // Guard an overrun of the combined table.
          if (cursor + repeatCount > hlit + hdist) {
            // Corruption.
            throw new Error("Code-length table overruns the declared symbol counts");
          }
          // The previous length.
          const previousLength = combinedLengths[cursor - 1];
          // Repeat it.
          for (let i = 0; i < repeatCount; i++) {
            // Store.
            combinedLengths[cursor] = previousLength;
            // Advance.
            cursor += 1;
          }
        } else if (symbol === 17) {
          // A run of 3..10 zeros.
          const repeatCount = reader.ReadBits(3) + 3;
          // Guard an overrun of the combined table.
          if (cursor + repeatCount > hlit + hdist) {
            // Corruption.
            throw new Error("Code-length table overruns the declared symbol counts");
          }
          // Write the zeros.
          for (let i = 0; i < repeatCount; i++) {
            // Store zero.
            combinedLengths[cursor] = 0;
            // Advance.
            cursor += 1;
          }
        } else {
          // A run of 11..138 zeros.
          const repeatCount = reader.ReadBits(7) + 11;
          // Guard an overrun of the combined table.
          if (cursor + repeatCount > hlit + hdist) {
            // Corruption.
            throw new Error("Code-length table overruns the declared symbol counts");
          }
          // Write the zeros.
          for (let i = 0; i < repeatCount; i++) {
            // Store zero.
            combinedLengths[cursor] = 0;
            // Advance.
            cursor += 1;
          }
        }
      }
      // Split the combined table.
      const literalLengths = combinedLengths.subarray(0, hlit);
      // The distance part.
      const distanceLengths = combinedLengths.subarray(hlit);
      // The end-of-block code must exist.
      if (literalLengths[256] === 0) {
        // Corruption.
        throw new Error("The dynamic block has no end-of-block code");
      }
      // Build and return both decoders.
      return { DecodeLiteral: MakeDecoder(literalLengths), DecodeDistance: MakeDecoder(distanceLengths) };
    }

    // The block loop.
    for (;;) {
      // The final-block flag.
      const isFinal = reader.ReadBits(1);
      // The block type.
      const blockType = reader.ReadBits(2);
      // Dispatch.
      if (blockType === 0) {
        // A stored block.
        InflateStored();
      } else if (blockType === 1) {
        // A fixed-Huffman block.
        InflateCompressed(FixedLiteralDecoder, FixedDistanceDecoder);
      } else if (blockType === 2) {
        // A dynamic-Huffman block.
        const dynamic = ReadDynamicDecoders();
        // Inflate with the dynamic trees.
        InflateCompressed(dynamic.DecodeLiteral, dynamic.DecodeDistance);
      } else {
        // Block type 3 is reserved.
        throw new Error("Reserved deflate block type encountered");
      }
      // Stop after the final block.
      if (isFinal) {
        // Done.
        break;
      }
    }

    // Assemble the output.
    const output = new Uint8Array(totalLength);
    // The write cursor.
    let writeCursor = 0;
    // Copy the completed chunks.
    for (const completedChunk of outputChunks) {
      // Copy it.
      output.set(completedChunk, writeCursor);
      // Advance.
      writeCursor += completedChunk.length;
    }
    // Copy the tail chunk.
    if (chunkLength > 0) {
      // Copy the used region.
      output.set(chunk.subarray(0, chunkLength), writeCursor);
    }
    // Return the assembled output.
    return output;
  }

  // ------------------------------------------------------------------
  // The BZIP2 decoder (ZIP method 12): Huffman, MTF, BWT inverse and RLE.
  // ------------------------------------------------------------------

  // Build bzip2's own CRC-32 table (the non-reflected 0x04C11DB7 polynomial, MSB-first).
  const BzCrcTable = (() => {
    // Start from an empty table.
    const table = new Uint32Array(256);
    // Fill every table slot.
    for (let i = 0; i < 256; i++) {
      // Seed the slot with its index in the high byte.
      let value = (i << 24) >>> 0;
      // Run the eight shift steps.
      for (let bit = 0; bit < 8; bit++) {
        // Apply the polynomial when the top bit is set.
        value = ((value & 0x80000000) !== 0) ? (((value << 1) ^ 0x04c11db7) >>> 0) : ((value << 1) >>> 0);
      }
      // Store the finished slot.
      table[i] = value >>> 0;
    }
    // Return the completed table.
    return table;
  })();

  // Compute bzip2's CRC-32 (the MSB-first variant bzip2 verifies every block with).
  function BzCrc32(bytes) {
    // Start from the inverted zero state.
    let crc = 0xffffffff;
    // Process every byte.
    for (let i = 0; i < bytes.length; i++) {
      // Fold the byte in through the high byte of the state.
      crc = (((crc << 8) >>> 0) ^ BzCrcTable[(crc >>> 24) ^ bytes[i]]) >>> 0;
    }
    // Invert the state for the final value.
    return (crc ^ 0xffffffff) >>> 0;
  }

  // A big-endian (MSB-first) bit reader for bzip2 streams.
  function BzBitReader(bytes) {
    // The source bytes.
    const source = bytes;
    // The byte cursor.
    let bytePosition = 0;
    // The pending bit accumulator (unconsumed bits sit in its low end).
    let bitBuffer = 0;
    // How many bits are pending in the accumulator.
    let bitCount = 0;

    // Read up to 24 bits, most significant bit first.
    function ReadBits(count) {
      // Top up the accumulator until it holds enough bits.
      while (bitCount < count) {
        // Guard against a truncated stream.
        if (bytePosition >= source.length) {
          // A truncated stream is corruption.
          throw new Error("Unexpected end of the bzip2 stream");
        }
        // Queue the next byte below the pending bits.
        bitBuffer = (bitBuffer << 8) | source[bytePosition];
        // Advance.
        bytePosition += 1;
        // Count the byte's bits.
        bitCount += 8;
      }
      // Extract the requested bits from the top of the accumulator.
      const value = (bitBuffer >>> (bitCount - count)) & ((1 << count) - 1);
      // Drop them from the accumulator.
      bitBuffer &= (1 << (bitCount - count)) - 1;
      // Recount.
      bitCount -= count;
      // Return the value.
      return value;
    }

    // Expose the reader.
    return { ReadBits };
  }

  // Build a canonical MSB-first Huffman decoder from bzip2-style code lengths.
  function BzMakeDecoder(codeLengths) {
    // Count codes per length.
    const counts = new Int32Array(24);
    // Tally.
    for (const length of codeLengths) {
      // Count it.
      counts[length] += 1;
    }
    // Length zero means unused.
    counts[0] = 0;
    // Sort symbols by length then value.
    const offsets = new Int32Array(24);
    // Build the offsets.
    for (let length = 1; length < 23; length++) {
      // Accumulate.
      offsets[length + 1] = offsets[length] + counts[length];
    }
    // The symbol table sorted by code.
    const symbols = new Int32Array(codeLengths.length);
    // Place every symbol.
    for (let symbol = 0; symbol < codeLengths.length; symbol++) {
      // Place it when used.
      if (codeLengths[symbol] !== 0) {
        // Put it at its slot.
        symbols[offsets[codeLengths[symbol]]] = symbol;
        // Advance the offset.
        offsets[codeLengths[symbol]] += 1;
      }
    }
    // The decode function walking the canonical code space MSB-first.
    return function Decode(reader) {
      // Start at the root.
      let code = 0;
      // The first code of the current length.
      let first = 0;
      // The symbol index base.
      let index = 0;
      // Walk lengths 1..23.
      for (let length = 1; length <= 23; length++) {
        // Read one bit, most significant first.
        code = (code << 1) | reader.ReadBits(1);
        // The count of codes at this length.
        const count = counts[length];
        // Check whether the code lands inside this length's range.
        if ((code - first < count)) {
          // Return the symbol.
          return symbols[index + (code - first)];
        }
        // Advance the symbol base.
        index += count;
        // Shift the code space up.
        first = (first + count) << 1;
      }
      // No code matched: corruption.
      throw new Error("Invalid Huffman code in the bzip2 stream");
    };
  }

  // Decode one bzip2 block through the reader and append its bytes to the output; returns the block CRC.
  function DecodeBzip2Block(reader, output) {
    // The block CRC, 32 bits most significant first (forced unsigned: a plain << produces a
    // SIGNED int32 in JavaScript, and high-bit CRCs compared as negatives never match).
    const blockCrc = ((reader.ReadBits(16) << 16) | reader.ReadBits(16)) >>> 0;
    // The deprecated randomization flag.
    const randomized = reader.ReadBits(1);
    // Modern bzip2 never writes randomized blocks; refuse them honestly instead of guessing.
    if ((randomized !== 0)) {
      // The honest limitation.
      throw new Error("This bzip2 stream uses a randomized block, which Floatam cannot decode.");
    }
    // The BWT origin pointer.
    const origPtr = reader.ReadBits(24);
    // The 16 byte-map bits for the high nibbles.
    const mapBits = [];
    // Read them.
    for (let j = 0; j < 16; j++) {
      // One bit per nibble.
      mapBits.push(reader.ReadBits(1));
    }
    // The bytes actually in use.
    const used = [];
    // Walk every mapped nibble.
    for (let j = 0; j < 16; j++) {
      // Mapped nibbles carry a 16-bit map of their own.
      if ((mapBits[j] !== 0)) {
        // Read the low-nibble map.
        for (let k = 0; k < 16; k++) {
          // A set bit marks the byte in use.
          if ((reader.ReadBits(1) !== 0)) {
            // Record the byte value.
            used.push(j * 16 + k);
          }
        }
      }
    }
    // A block needs at least one byte in use.
    if ((used.length === 0)) {
      // Corruption.
      throw new Error("Corrupt bzip2 stream: a block declares no bytes in use.");
    }
    // The alphabet adds the two run markers and the end-of-block symbol.
    const alphaSize = used.length + 2;
    // The number of Huffman table groups (2 to 6).
    const nGroups = reader.ReadBits(3);
    // Guard the group count.
    if ((nGroups < 2) || (nGroups > 6)) {
      // Corruption.
      throw new Error("Corrupt bzip2 stream: the block declares an impossible Huffman group count.");
    }
    // The number of table selectors.
    const nSelectors = reader.ReadBits(15);
    // The MTF-encoded selectors.
    const selectorMtf = [];
    // Read every selector as a unary value.
    for (let i = 0; i < nSelectors; i++) {
      // The unary counter.
      let j = 0;
      // Count the one bits.
      while ((reader.ReadBits(1) !== 0)) {
        // Advance.
        j += 1;
        // Guard the value against missing tables.
        if ((j >= nGroups)) {
          // Corruption.
          throw new Error("Corrupt bzip2 stream: a selector references a missing Huffman table.");
        }
      }
      // Record the MTF value.
      selectorMtf.push(j);
    }
    // The running group order for the MTF undo.
    const groupsOrder = [];
    // Seed it with the identity order.
    for (let i = 0; i < nGroups; i++) {
      // Identity.
      groupsOrder.push(i);
    }
    // The decoded selectors.
    const selectors = [];
    // Undo the MTF coding.
    for (const mtfValue of selectorMtf) {
      // Pull the selected group out of the order.
      const group = groupsOrder.splice(mtfValue, 1)[0];
      // Move it to the front.
      groupsOrder.unshift(group);
      // Record the decoded selector.
      selectors.push(group);
    }
    // The Huffman decoders, one per group.
    const tables = [];
    // Read every group's code lengths.
    for (let t = 0; t < nGroups; t++) {
      // The running code length, seeded with five bits.
      let curr = reader.ReadBits(5);
      // The lengths of this table.
      const lengths = [];
      // Read the alphabet's lengths as deltas.
      for (let i = 0; i < alphaSize; i++) {
        // Read deltas until a zero bit ends the field.
        for (;;) {
          // A zero bit ends this length.
          if ((reader.ReadBits(1) === 0)) {
            // Done.
            break;
          }
          // The second bit selects the direction.
          if ((reader.ReadBits(1) === 0)) {
            // Longer.
            curr += 1;
          } else {
            // Shorter.
            curr -= 1;
          }
        }
        // Guard the length range.
        if ((curr < 1) || (curr > 20)) {
          // Corruption.
          throw new Error("Corrupt bzip2 stream: a Huffman code length is out of range.");
        }
        // Record the length.
        lengths.push(curr);
      }
      // Build the group's decoder.
      tables.push(BzMakeDecoder(lengths));
    }
    // The MTF byte list starts in identity order.
    const mtf = [];
    // Seed it.
    for (let i = 0; i < used.length; i++) {
      // Identity.
      mtf.push(i);
    }
    // The BWT bytes.
    const bwt = [];
    // The selector cursor.
    let selectorIndex = 0;
    // The symbols left in the current group.
    let groupPosition = 0;
    // The active Huffman decoder.
    let decode = null;
    // The end-of-block symbol.
    const eob = used.length + 1;

    // Decode the next symbol, switching Huffman tables every fifty symbols.
    function NextSymbol() {
      // Switch tables when the group is exhausted.
      if ((groupPosition === 0)) {
        // Guard the selector count.
        if ((selectorIndex >= nSelectors)) {
          // Corruption.
          throw new Error("Corrupt bzip2 stream: the block needs more selectors than it declares.");
        }
        // Pick the next table.
        decode = tables[selectors[selectorIndex]];
        // Advance.
        selectorIndex += 1;
        // Fifty symbols per selector.
        groupPosition = 50;
      }
      // Count down.
      groupPosition -= 1;
      // Decode through the active table.
      return decode(reader);
    }

    // Read the symbol stream until the end-of-block symbol.
    for (;;) {
      // Decode one symbol.
      let symbol = NextSymbol();
      // RUNA and RUNB symbols accumulate repeat counts for the front byte.
      if ((symbol <= 1)) {
        // The run length accumulator.
        let es = 0;
        // The run multiplier.
        let n = 1;
        // Walk the run markers.
        while ((symbol <= 1)) {
          // RUNA adds one and RUNB adds two, scaled by the multiplier.
          es += ((symbol === 0) ? 1 : 2) * n;
          // The next multiplier.
          n *= 2;
          // Decode the next symbol.
          symbol = NextSymbol();
        }
        // The run repeats the front MTF byte.
        const front = mtf[0];
        // Append the run to the BWT bytes.
        for (let i = 0; i < es; i++) {
          // Append one byte.
          bwt.push(used[front]);
        }
      }
      // The end-of-block symbol stops the stream.
      if ((symbol === eob)) {
        // Done.
        break;
      }
      // A normal symbol is an MTF rank.
      const rank = symbol - 1;
      // Guard the rank.
      if ((rank < 0) || (rank >= mtf.length)) {
        // Corruption.
        throw new Error("Corrupt bzip2 stream: a symbol decodes outside the byte map.");
      }
      // Pull the entry at the rank.
      const seq = mtf.splice(rank, 1)[0];
      // Move it to the front.
      mtf.unshift(seq);
      // Append the BWT byte.
      bwt.push(used[seq]);
    }
    // Every declared selector must be consumed.
    if ((selectorIndex !== nSelectors)) {
      // Corruption.
      throw new Error("Corrupt bzip2 stream: the block declares unused selectors.");
    }
    // The block length.
    const n = bwt.length;
    // Guard the origin pointer.
    if ((origPtr >= n)) {
      // Corruption.
      throw new Error("Corrupt bzip2 stream: the block origin pointer is out of range.");
    }
    // The byte counts.
    const counts = new Int32Array(256);
    // Count every BWT byte.
    for (const byte of bwt) {
      // Tally.
      counts[byte] += 1;
    }
    // The cumulative starts.
    const starts = new Int32Array(256);
    // The running total.
    let total = 0;
    // Build the starts.
    for (let c = 0; c < 256; c++) {
      // This byte's start.
      starts[c] = total;
      // Advance.
      total += counts[c];
    }
    // The running rank counters.
    const rank = starts.slice();
    // The LF mapping.
    const lf = new Int32Array(n);
    // Build it.
    for (let i = 0; i < n; i++) {
      // The LF link of position i.
      lf[i] = rank[bwt[i]];
      // Advance the rank.
      rank[bwt[i]] += 1;
    }
    // The rotation walk starts at the origin pointer.
    let p = origPtr;
    // The decoded rotation.
    const rotation = new Uint8Array(n);
    // Walk backwards from the end.
    for (let k = n - 1; k >= 0; k--) {
      // Take the byte at the pointer.
      rotation[k] = bwt[p];
      // Follow the LF link.
      p = lf[p];
    }
    // The final RLE decode: four equal bytes plus a count byte mean 4 + count copies.
    // The block output.
    const blockOut = [];
    // The rotation cursor.
    let i = 0;
    // Walk the rotation.
    while ((i < n)) {
      // Check for four equal bytes.
      if ((i + 3 < n) && (rotation[i] === rotation[i + 1]) && (rotation[i + 1] === rotation[i + 2]) && (rotation[i + 2] === rotation[i + 3])) {
        // The count byte must exist.
        if ((i + 4 >= n)) {
          // Corruption.
          throw new Error("Corrupt bzip2 stream: a run is missing its count byte.");
        }
        // The run count.
        const run = rotation[i + 4];
        // Append 4 + run copies.
        for (let r = 0; r < 4 + run; r++) {
          // Append one byte.
          blockOut.push(rotation[i]);
        }
        // Skip the four bytes and the count byte.
        i += 5;
      } else {
        // A plain byte.
        blockOut.push(rotation[i]);
        // Advance.
        i += 1;
      }
    }
    // Verify the block CRC.
    if ((BzCrc32(new Uint8Array(blockOut)) !== blockCrc)) {
      // Corruption.
      throw new Error("Corrupt bzip2 stream: a block failed its CRC check.");
    }
    // Append the block to the stream output.
    for (const byte of blockOut) {
      // Append one byte.
      output.push(byte);
    }
    // Return the block CRC for the combined check.
    return blockCrc;
  }

  // Decode a complete bzip2 stream (the multi-block container bzip2 files use).
  function DecodeBzip2(payload) {
    // The stream header is "BZh" plus a level digit.
    if ((payload.length < 4) || (payload[0] !== 0x42) || (payload[1] !== 0x5a) || (payload[2] !== 0x68)) {
      // An honest format error.
      throw new Error("Corrupt bzip2 stream: the BZh magic is missing.");
    }
    // The reader starts after the four header bytes.
    const reader = BzBitReader(payload.subarray(4));
    // The combined CRC across blocks.
    let combined = 0;
    // The output accumulator.
    const output = [];
    // Walk the blocks.
    for (;;) {
      // The 48-bit block magic, read as two 24-bit halves.
      const magic = reader.ReadBits(24) * 16777216 + reader.ReadBits(24);
      // A data block.
      if ((magic === 0x314159265359)) {
        // Decode it and fold its CRC into the combined value.
        const blockCrc = DecodeBzip2Block(reader, output);
        // The bzip2 combined-CRC rotation.
        combined = ((((combined << 1) | (combined >>> 31)) >>> 0) ^ blockCrc) >>> 0;
        // Continue with the next block.
        continue;
      }
      // The end-of-stream magic.
      if ((magic === 0x177245385090)) {
        // The stored combined CRC (forced unsigned, like the block CRC above).
        const stored = ((reader.ReadBits(16) << 16) | reader.ReadBits(16)) >>> 0;
        // Verify it.
        if ((stored !== combined)) {
          // Corruption.
          throw new Error("Corrupt bzip2 stream: the combined CRC check failed.");
        }
        // Stop.
        break;
      }
      // Anything else is corruption.
      throw new Error("Corrupt bzip2 stream: an unknown block magic was found.");
    }
    // Assemble and return the output.
    return new Uint8Array(output);
  }

  // ------------------------------------------------------------------
  // The LZMA decoder (ZIP method 14): range coding over literal, length and distance models.
  // ------------------------------------------------------------------

  // Decode a ZIP-framed LZMA payload: version bytes, a property field, then the raw LZMA1 stream.
  function DecodeLzmaZip(payload, outSize) {
    // The framing needs the version and property fields.
    if ((payload.length < 7)) {
      // An honest format error.
      throw new Error("Corrupt LZMA entry: the header is too short.");
    }
    // The property field size (two little-endian bytes after the version).
    const propertySize = payload[2] | (payload[3] << 8);
    // The property field must hold the properties byte and the dictionary size.
    if ((propertySize < 5) || (4 + propertySize > payload.length)) {
      // An honest format error.
      throw new Error("Corrupt LZMA entry: the property field is malformed.");
    }
    // The lclppb properties byte follows the framing header.
    const lclppb = payload[4];
    // Guard the properties value.
    if ((lclppb >= 9 * 5 * 5)) {
      // An honest format error.
      throw new Error("Corrupt LZMA entry: the properties byte is invalid.");
    }
    // The raw LZMA1 stream starts after the property field.
    const streamStart = 4 + propertySize;
    // Decode the raw stream into exactly the declared size.
    return DecodeLzma(payload, streamStart, lclppb, outSize);
  }

  // Build a length coder's probability set.
  function MakeLzmaLengthCoder() {
    // The first choice bit.
    const choice = new Int32Array(1).fill(1024);
    // The second choice bit.
    const choice2 = new Int32Array(1).fill(1024);
    // The low length models per position state.
    const low = [];
    // The mid length models per position state.
    const mid = [];
    // Allocate the per-state arrays.
    for (let i = 0; i < 16; i++) {
      // The low model.
      low.push(new Int32Array(8).fill(1024));
      // The mid model.
      mid.push(new Int32Array(8).fill(1024));
    }
    // The high length models.
    const high = new Int32Array(256).fill(1024);
    // Return the coder.
    return { Choice: choice, Choice2: choice2, Low: low, Mid: mid, High: high };
  }

  // Decode a raw LZMA1 stream with the given properties into exactly outSize bytes.
  function DecodeLzma(source, start, lclppb, outSize) {
    // Split the properties byte into pb, lp and lc.
    const pb = Math.floor(lclppb / 45);
    // The literal position bits.
    const lp = Math.floor((lclppb % 45) / 9);
    // The literal context bits.
    const lc = lclppb % 9;
    // The literal model (0x300 probabilities per literal state).
    const litProbs = new Int32Array(0x300 << (lc + lp)).fill(1024);
    // The match model.
    const isMatch = new Int32Array(192).fill(1024);
    // The rep-match model.
    const isRep = new Int32Array(12).fill(1024);
    // The rep0-selection models.
    const isRepG0 = new Int32Array(12).fill(1024);
    // The rep1-selection models.
    const isRepG1 = new Int32Array(12).fill(1024);
    // The rep2-selection models.
    const isRepG2 = new Int32Array(12).fill(1024);
    // The rep0-length models.
    const isRep0Long = new Int32Array(192).fill(1024);
    // The pos-slot models, one per length state.
    const posSlot = [];
    // Allocate them.
    for (let i = 0; i < 4; i++) {
      // One model of 64 nodes.
      posSlot.push(new Int32Array(64).fill(1024));
    }
    // The special-position models.
    const specPos = new Int32Array(128).fill(1024);
    // The align models.
    const align = new Int32Array(16).fill(1024);
    // The match length coder.
    const lenCoder = MakeLzmaLengthCoder();
    // The rep-match length coder.
    const repLenCoder = MakeLzmaLengthCoder();
    // The output buffer.
    const out = new Uint8Array(outSize);
    // The output cursor.
    let outCursor = 0;
    // The range coder's range.
    let range = 0xffffffff;
    // The range coder's code value.
    let code = 0;
    // The stream cursor.
    let position = start;
    // The LZMA state.
    let state = 0;
    // The four repeat distances.
    let rep0 = 0;
    let rep1 = 0;
    let rep2 = 0;
    let rep3 = 0;
    // The position-state mask.
    const posStateMask = (1 << pb) - 1;

    // Read the next byte of the stream, zero past the end.
    function NextByte() {
      // Zero bytes keep the arithmetic stable past a truncated stream.
      if ((position >= source.length)) {
        // A zero byte.
        return 0;
      }
      // Take the byte.
      const byteValue = source[position];
      // Advance.
      position += 1;
      // Return it.
      return byteValue;
    }

    // Normalize the range coder.
    function Normalize() {
      // Refill while the range is too small.
      while ((range < 0x1000000)) {
        // Shift the range up.
        range = (range << 8) >>> 0;
        // Shift the code up and feed the next byte in.
        code = ((code << 8) | NextByte()) >>> 0;
      }
    }

    // Decode one bit through a probability.
    function DecodeBit(probs, index) {
      // The probability.
      const prob = probs[index];
      // The bound.
      const bound = (range >>> 11) * prob;
      // The zero branch.
      if ((code < bound)) {
        // Narrow the range.
        range = bound;
        // Move the probability up.
        probs[index] = prob + ((2048 - prob) >> 5);
        // Refill.
        Normalize();
        // The bit.
        return 0;
      }
      // Subtract the bound from the code.
      code -= bound;
      // Narrow the range from the top.
      range = (range - bound) >>> 0;
      // Move the probability down.
      probs[index] = prob - (prob >> 5);
      // Refill.
      Normalize();
      // The bit.
      return 1;
    }

    // Decode bits without a probability model (used by long distances). The reference contract:
    // halve the range, subtract it from the code; a NON-NEGATIVE remainder is the bit ONE (the
    // code keeps the reduced value), a negative remainder is the bit ZERO (the code is restored).
    function DecodeDirectBits(count) {
      // The result.
      let result = 0;
      // Read every bit.
      for (let i = 0; i < count; i++) {
        // Halve the range.
        range = range >>> 1;
        // Subtract the halved range from the code (the subtraction may go negative in JS math).
        code = code - range;
        // The negative-remainder flag.
        const underflow = (code < 0) ? 1 : 0;
        // A negative remainder means the bit is ZERO and the code is restored.
        if ((underflow === 1)) {
          // Add the range back.
          code = code + range;
        }
        // The bit itself (one when the remainder stayed non-negative).
        const bit = 1 - underflow;
        // Shift the bit into the result.
        result = (result << 1) | bit;
        // Refill.
        Normalize();
      }
      // Return the value.
      return result;
    }

    // Decode a multi-bit value LSB-first through a probability array.
    function ReverseDecodeTree(probs, baseIndex, count) {
      // The result.
      let result = 0;
      // Walk the bits.
      for (let i = 0; i < count; i++) {
        // Decode one bit.
        const bit = DecodeBit(probs, baseIndex + i);
        // Place it at bit i.
        result |= bit << i;
      }
      // Return the value.
      return result;
    }

    // Decode one literal byte through the literal model.
    function DecodeLiteral(rep0Distance) {
      // The previous byte (zero at the start of the stream).
      const prevByte = (outCursor > 0) ? out[outCursor - 1] : 0;
      // The literal state from the position and the previous byte.
      const litState = ((outCursor & ((1 << lp) - 1)) << lc) + (prevByte >>> (8 - lc));
      // The probability base.
      const base = 0x300 * litState;
      // Matched-literal mode after match states (the rep0 convention is ZERO-BASED, exactly
      // as the specification keeps it: the real distance is rep0 + 1 - GetByte(rep0 + 1)). This
      // is the reference SDK's shape: EIGHT fixed iterations with the offs/bit dynamic index -
      // while the decoded bits agree with the match bits the index reads the (1 + matchBit)
      // sub-tree, and the first disagreement drops offs to zero so every later bit reads the
      // PLAIN sub-tree (the break-to-plain of the specification text, emulated by the index
      // arithmetic instead of an early exit).
      if ((state >= 7)) {
        // The predicted byte at the real rep0 distance (the zero-based value plus one).
        let matchByte = out[outCursor - (rep0Distance + 1)];
        // The sub-tree selector, 0x100 while still matching (the SDK's offs register).
        let offs = 0x100;
        // The symbol under construction.
        let symbol = 1;
        // Walk EXACTLY eight bits (the fixed unroll of the reference decoder).
        for (let i = 0; i < 8; i += 1) {
          // Shift the prediction up (kept unmasked so bit eight stays readable, exactly the C).
          matchByte += matchByte;
          // The previous offs.
          const bitPrev = offs;
          // The new offs: the old offs AND the shifted prediction.
          offs = offs & matchByte;
          // Decode through the dynamic context index.
          const bit = DecodeBit(litProbs, base + offs + bitPrev + symbol);
          // A decoded zero flips the offs by the previous bit (the SDK's A0 action).
          if ((bit === 0)) {
            // The flip.
            offs = offs ^ bitPrev;
          }
          // Grow the symbol.
          symbol = (symbol << 1) | bit;
        }
        // Return the decoded byte.
        return symbol - 0x100;
      }
      // The plain literal tree.
      // The symbol under construction.
      let symbol = 1;
      // Walk the tree.
      while ((symbol < 0x100)) {
        // Decode one bit.
        const bit = DecodeBit(litProbs, base + symbol);
        // Grow.
        symbol = (symbol << 1) | bit;
      }
      // Return the decoded byte.
      return symbol - 0x100;
    }

    // Decode a value through a NORMAL bit tree (MSB first - the m-walk of the specification).
    function DecodeTreeMsb(probs, count) {
      // The node index, starting at the root.
      let m = 1;
      // Read every bit, descending the tree.
      for (let i = 0; i < count; i += 1) {
        // One node bit (the FIRST bit read is the value's most significant bit).
        m = (m << 1) + DecodeBit(probs, m);
      }
      // The value minus the tree base.
      return m - (1 << count);
    }

    // Decode a length through a length coder. The three length trees are NORMAL (MSB-first) bit
    // trees in the specification - the reverse scheme belongs to the distance extras and the
    // align bits, not to the lengths.
    function DecodeLength(coder, posState) {
      // The first choice selects the low model.
      if ((DecodeBit(coder.Choice, 0) === 0)) {
        // Three low bits through the normal tree.
        return DecodeTreeMsb(coder.Low[posState], 3);
      }
      // The second choice selects the mid model.
      if ((DecodeBit(coder.Choice2, 0) === 0)) {
        // Eight plus three mid bits through the normal tree.
        return 8 + DecodeTreeMsb(coder.Mid[posState], 3);
      }
      // Sixteen plus eight high bits through the normal tree.
      return 16 + DecodeTreeMsb(coder.High, 8);
    }

    // Decode a match distance for the given match length.
    function DecodeDistance(length) {
      // The length state selects the slot model.
      const lenState = Math.min(3, length - 2);
      // The pos-slot tree walk, six bits.
      let m = 1;
      // Walk the six bits.
      for (let i = 0; i < 6; i++) {
        // One node bit.
        const bit = DecodeBit(posSlot[lenState], m);
        // Grow the node index.
        m = (m << 1) | bit;
      }
      // The slot value.
      const slot = m - 64;
      // Slots under four encode themselves.
      if ((slot < 4)) {
        // The distance is the slot.
        return slot;
      }
      // The direct-bit count.
      const numDirectBits = (slot >>> 1) - 1;
      // The base distance. Computed through multiplication, NOT the << operator: JavaScript's
      // bitwise shift works on SIGNED 32-bit values, so (2 | 1) << 30 (the end-of-stream marker's
      // slot) wrapped to -1073741824 and poisoned every large distance after it.
      let dist = (2 | (slot & 1)) * Math.pow(2, numDirectBits);
      // Small slots use the special-position models: the SDK's variable-step reverse tree,
      // where the index starts at (base distance + 1) and the m-walk accumulates the value INTO
      // the index (value = index - m at the end; a flat baseIndex+i walk misreads the layout).
      if ((slot < 14)) {
        // The step register.
        let m = 1;
        // The walking index, starting at the base distance plus one.
        let idx = dist + 1;
        // Read the extras, one per step.
        for (let i = 0; i < numDirectBits; i += 1) {
          // One bit at the current index.
          const bit = DecodeBit(specPos, idx);
          // The zero branch advances the index by the step, then doubles the step.
          if ((bit === 0)) {
            // Advance.
            idx += m;
            // Double.
            m += m;
          } else {
            // The one branch doubles the step first, then advances.
            m += m;
            // Advance by the doubled step.
            idx += m;
          }
        }
        // The value IS the index minus the final step.
        dist = idx - m;
      } else {
        // Large slots read direct bits, then the align bits (multiplied, not shifted — the same
        // signed-shift hazard as the base distance above).
        dist += DecodeDirectBits(numDirectBits - 4) * 16;
        // The four align bits through the SDK's i-evolution tree: bit zero reads index one; each
        // zero advances i by the level's power of two, each one by twice it; the final zero
        // subtracts eight; the value IS the resulting index.
        let i = 1;
        // The four levels.
        for (let k = 0; k < 4; k += 1) {
          // One bit at the current index.
          const bit = DecodeBit(align, i);
          // The three full levels advance.
          if ((k < 3)) {
            // Advance by m or 2m.
            i += (1 << k) * (bit === 0 ? 1 : 2);
          } else if ((bit === 0)) {
            // The last zero subtracts the level's eight.
            i -= 8;
          }
        }
        // Add the align value.
        dist += i;
      }
      // Return the distance.
      return dist;
    }

    // Copy a match at the given REAL distance and length (overlaps repeat correctly). The callers
    // convert the zero-based rep0/dist values into real distances (value + 1) before this point.
    function CopyMatch(realDistance, matchLength) {
      // Guard the distance against reaching before the output start.
      if ((realDistance < 1) || (realDistance > outCursor)) {
        // Corruption.
        throw new Error("Corrupt LZMA stream: a match distance reaches before the start of the output.");
      }
      // Copy the match byte by byte.
      for (let i = 0; i < matchLength; i++) {
        // Copy one byte.
        out[outCursor] = out[outCursor - realDistance];
        // Advance.
        outCursor += 1;
      }
    }

    // The first byte of the range coder must be zero.
    if ((position >= source.length) || (source[position] !== 0)) {
      // An honest format error.
      throw new Error("Corrupt LZMA stream: the range coder init byte is not zero.");
    }
    // Skip the init byte.
    position += 1;
    // The init code is the next four bytes, big-endian.
    code = 0;
    // Read them.
    for (let i = 0; i < 4; i++) {
      // Shift one byte in.
      code = (code << 8) | NextByte();
    }

    // Decode until the output is complete.
    while ((outCursor < outSize)) {
      // The position state.
      const posState = outCursor & posStateMask;
      // The state snapshot.
      const prevState = state;
      // The literal branch.
      if ((DecodeBit(isMatch, (prevState << 4) + posState) === 0)) {
        // Decode the literal.
        const byteValue = DecodeLiteral(rep0);
        // Store it.
        out[outCursor] = byteValue;
        // Advance.
        outCursor += 1;
        // Update the state.
        if ((prevState < 4)) {
          // Literal states.
          state = 0;
        } else if ((prevState < 10)) {
          // Match states drop by three.
          state = prevState - 3;
        } else {
          // Long match states drop by six.
          state = prevState - 6;
        }
        // Continue with the next symbol.
        continue;
      }
      // The rep-match branch.
      if ((DecodeBit(isRep, prevState) !== 0)) {
        // The rep0 shortcut branch.
        if ((DecodeBit(isRepG0, prevState) === 0)) {
          // The short rep copies one byte at rep0.
          if ((DecodeBit(isRep0Long, (prevState << 4) + posState) === 0)) {
            // Guard the real distance (the zero-based rep0 plus one must stay inside the output).
            if ((rep0 + 1 < 1) || (rep0 + 1 > outCursor)) {
              // Corruption.
              throw new Error("Corrupt LZMA stream: a short-rep distance reaches before the start of the output.");
            }
            // Copy the byte at the real rep0 distance.
            out[outCursor] = out[outCursor - (rep0 + 1)];
            // Advance.
            outCursor += 1;
            // Update the state.
            state = (prevState < 7) ? 9 : 11;
            // Continue.
            continue;
          }
        } else {
          // Choose among the deeper reps.
          // The chosen distance.
          let chosenDistance;
          // The rep1 branch.
          if ((DecodeBit(isRepG1, prevState) === 0)) {
            // rep1.
            chosenDistance = rep1;
          } else {
            // The rep2 branch.
            if ((DecodeBit(isRepG2, prevState) === 0)) {
              // rep2.
              chosenDistance = rep2;
            } else {
              // rep3.
              chosenDistance = rep3;
              // Push rep2 into rep3.
              rep3 = rep2;
            }
            // Push rep1 into rep2.
            rep2 = rep1;
          }
          // Push rep0 into rep1.
          rep1 = rep0;
          // The chosen distance becomes rep0.
          rep0 = chosenDistance;
        }
        // Decode the rep-match length.
        const repLength = DecodeLength(repLenCoder, posState) + 2;
        // Update the state.
        state = (prevState < 7) ? 8 : 11;
        // Copy the rep match at the real distance (the zero-based rep0 plus one).
        CopyMatch(rep0 + 1, repLength);
      } else {
        // A plain match: decode the length first.
        const matchLength = DecodeLength(lenCoder, posState) + 2;
        // Push the reps down.
        rep3 = rep2;
        // Push.
        rep2 = rep1;
        // Push.
        rep1 = rep0;
        // Decode the distance.
        const dist = DecodeDistance(matchLength);
        // The end-of-stream marker.
        if ((dist === 0xffffffff)) {
          // Stop decoding.
          break;
        }
        // The new rep0 (ZERO-BASED, kept exactly as the specification keeps it: the real
        // distance of this match is dist + 1, and every rep path below adds the one itself).
        rep0 = dist;
        // Update the state.
        state = (prevState < 7) ? 7 : 10;
        // Copy the match at the real distance (the zero-based value plus one).
        CopyMatch(dist + 1, matchLength);
      }
    }
    // Return the output (a short output fails the caller's size check honestly).
    return out;
  }

  // ------------------------------------------------------------------
  // The Zstandard decoder (ZIP method 93): frames, blocks, FSE and Huffman.
  // ------------------------------------------------------------------

  // The baselines for the literals-length codes 0..35 (the Zstandard format specification).
  const ZstdLitLenBases = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];

  // The extra bits carried by each literals-length code.
  const ZstdLitLenExtras = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

  // The baselines for the match-length codes 0..52 (codes 0..31 encode the length itself plus three).
  const ZstdMatchLenBases = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539];

  // The extra bits carried by each match-length code.
  const ZstdMatchLenExtras = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];




  // A backwards bit reader for the FSE and Huffman streams (Zstandard writes bitstreams forward
  // and reads them from the end; the first bit read becomes the value's most significant bit).
  function ZstdBitReader(bytes) {
    // The stream bytes (exactly the stream, nothing more).
    const source = bytes;
    // The last byte must be non-zero (it carries the end-of-stream flag bit).
    if ((source.length === 0) || (source[source.length - 1] === 0)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: a bitstream lacks its end flag.");
    }
    // The flag bit sits at the highest set bit of the last byte (clz32 counts the LEADING zeros
    // of a 32-bit word, so the set-bit position is 31 minus that count — a plain 7-minus
    // miscomputed every last byte below 0x80 and corrupted the stream's bit total).
    const flagBit = 31 - Math.clz32(source[source.length - 1]);
    // The useful bits of the whole stream (the flag and the padding above it are excluded).
    const bitsTotal = flagBit + 8 * (source.length - 1);
    // The absolute bit cursor, DESCENDING through the stream: the FIRST bit to read is bit
    // (flagBit - 1) of the last byte, then the lower bits of that byte, then the earlier bytes
    // from their highest bit down — exactly the backward-reading order the format defines (the
    // 'start' of the bitstream is at the highest memory position, immediately below the flag).
    let bitCursor = (source.length - 1) * 8 + flagBit - 1;
    // The bits consumed so far (the overrun detector relies on the count running past the total).
    let consumed = 0;

    // Read one bit; bits missing past the stream's start read as zero.
    function ReadOne() {
      // Account first (a read past the start still counts).
      consumed += 1;
      // Nothing left: a zero bit.
      if ((bitCursor < 0)) {
        // Zero.
        return 0;
      }
      // The bit's byte.
      const byteIndex = bitCursor >> 3;
      // The bit's position in that byte.
      const bitIndex = bitCursor & 7;
      // Step the cursor down.
      bitCursor -= 1;
      // The bit value.
      return (source[byteIndex] >> bitIndex) & 1;
    }

    // Read count bits; the FIRST bit read becomes the value's MOST significant bit.
    function ReadBits(count) {
      // The assembled value.
      let value = 0;
      // Read every bit.
      for (let i = 0; i < count; i += 1) {
        // Shift the value up and add the next bit.
        value = (value << 1) | ReadOne();
      }
      // Hand the value back.
      return value;
    }

    // Peek the next count bits WITHOUT consuming (the first bit on top; zero padding past the
    // start, matching ReadBits so a peeked code is the code a read would return).
    function PeekBits(count) {
      // The assembled value.
      let value = 0;
      // Walk the probed bit positions.
      for (let i = 0; i < count; i += 1) {
        // The probed position.
        const probe = bitCursor - i;
        // The bit (zero past the start).
        const bit = (probe >= 0) ? ((source[probe >> 3] >> (probe & 7)) & 1) : 0;
        // Shift it in.
        value = (value << 1) | bit;
      }
      // Hand the value back.
      return value;
    }

    // Skip count bits (the consumption bookkeeping still runs, overrun included).
    function SkipBits(count) {
      // Drop every bit.
      for (let i = 0; i < count; i += 1) {
        // Account for it.
        consumed += 1;
        // Step the cursor when bits remain.
        if ((bitCursor >= 0)) {
          // Step down.
          bitCursor -= 1;
        }
      }
    }

    // Report exact consumption.
    function IsComplete() {
      // Equal counts mean exact consumption.
      return consumed === bitsTotal;
    }

    // Report whether reads ran past the stream's start.
    function IsOverrun() {
      // More consumed than existing bits.
      return consumed > bitsTotal;
    }

    // Hand the reader back.
    return { ReadBits, PeekBits, SkipBits, IsComplete, IsOverrun };
  }

  // Build an FSE decoding table from a normalized distribution (the specification's build rule:
  // "less than one" probabilities take rows from the table's end, the spread walks a fixed step,
  // and each symbol's rows get bit counts and baselines in ascending state order).
  function ZstdBuildFseTable(counts, maxSymbol, tableLog) {
    // The table geometry.
    const tableSize = 1 << tableLog;
    // The spread mask.
    const tableMask = tableSize - 1;
    // The spread step ((tableSize/2) + (tableSize/8) + 3), coprime with the table size.
    const step = (tableSize >> 1) + (tableSize >> 3) + 3;
    // The rows: symbol, bit count and baseline, indexed by state.
    const symbols = new Int32Array(tableSize);
    const bitCounts = new Int32Array(tableSize);
    const baselines = new Int32Array(tableSize);
    // The per-symbol walk positions, filled by the spread.
    const walkPositions = [];
    for (let s = 0; s <= maxSymbol; s++) {
      // One list per symbol.
      walkPositions.push([]);
    }
    // The spread cursor.
    let position = 0;
    // The low-probability boundary (rows above it are already taken).
    let highThreshold = tableSize - 1;
    // The "less than one" symbols claim their rows at the table's end FIRST — the spread's
    // skip rule depends on the boundary being final before any regular row is placed.
    for (let s = 0; s <= maxSymbol; s++) {
      // This symbol's normalized count.
      const count = counts[s];
      // A "less than one" probability takes one row at the end of the table, retreating.
      if ((count === -1)) {
        // The symbol.
        symbols[highThreshold] = s;
        // A full state reset reads tableLog bits.
        bitCounts[highThreshold] = tableLog;
        // The baseline is zero.
        baselines[highThreshold] = 0;
        // Retreat the boundary.
        highThreshold -= 1;
      }
    }
    // Lay down the regular symbols' rows on the modular walk.
    for (let s = 0; s <= maxSymbol; s++) {
      // This symbol's normalized count.
      const count = counts[s];
      // The "less than one" and unused symbols are already placed.
      if ((count <= 0)) {
        // Continue with the next symbol.
        continue;
      }
      // Regular symbols take count rows on the modular walk.
      for (let i = 0; i < count; i++) {
        // Place the symbol AT the current position (the walkPositions list only fed the
        // bit-count assignment; the symbol row itself must carry the symbol too).
        symbols[position] = s;
        // Record the walk position.
        walkPositions[s].push(position);
        // Advance by the step.
        position = (position + step) & tableMask;
        // Skip positions already taken by low-probability rows.
        while ((position > highThreshold)) {
          // Step again.
          position = (position + step) & tableMask;
        }
      }
    }
    // The spread must end exactly back where it started.
    if ((position !== 0)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: an FSE distribution does not fill its table.");
    }
    // Assign bit counts and baselines per symbol over its sorted rows.
    for (let s = 0; s <= maxSymbol; s++) {
      // This symbol's count.
      const count = counts[s];
      // Low-probability rows are already finished.
      if ((count <= 0)) {
        // Nothing more to do.
        continue;
      }
      // The symbol's state positions, sorted ascending.
      const rows = walkPositions[s].slice().sort((a, b) => a - b);
      // The next power of two at or above the count.
      let powerLog = 0;
      while ((count > (1 << powerLog))) {
        powerLog += 1;
      }
      // The base bit count for this symbol's rows.
      const baseBits = tableLog - powerLog;
      // The number of lowest states that read one extra bit (the doubled shares).
      const doubled = (1 << powerLog) - count;
      // The baselines run cyclically in state order, starting at the first smaller-bit row.
      let running = 0;
      for (let j = 0; j < count; j++) {
        // The cyclic row index.
        const i = (doubled + j) % count;
        // This row's bit count (the lowest doubled states read one extra bit).
        const rowBits = (i < doubled) ? baseBits + 1 : baseBits;
        // Store the row's fields.
        bitCounts[rows[i]] = rowBits;
        baselines[rows[i]] = running;
        // Advance the baseline by this row's share.
        running += 1 << rowBits;
      }
    }
    // Return the table.
    return { TableSize: tableSize, TableLog: tableLog, Symbol: symbols, Bits: bitCounts, Base: baselines };
  }

  // Read an FSE table description (a forward little-endian bitstream) and build the table;
  // returns the table and the byte length of the description.
  function ZstdReadFseTable(bytes, offset, maxSymbol, maxTableLog) {
    // Bits consumed by the description in total.
    let totalBits = 0;
    // The byte cursor (loads move forward).
    let bytePosition = offset;
    // The bit accumulator (LSB-first, the next bit at its low end).
    let bitBuffer = 0;
    // How many bits are pending in the accumulator.
    let bitCount = 0;

    // Read count bits little-endian (the first bit is the value's lowest bit).
    function NextBits(count) {
      // Top up while short.
      while ((bitCount < count)) {
        // Running past the buffer is corruption.
        if ((bytePosition >= bytes.length)) {
          // An honest error.
          throw new Error("Corrupt Zstandard stream: an FSE table description is truncated.");
        }
        // Queue the byte above the pending bits.
        bitBuffer |= bytes[bytePosition] << bitCount;
        // Advance.
        bytePosition += 1;
        // Count the byte's bits.
        bitCount += 8;
      }
      // The requested low bits.
      const value = bitBuffer & ((1 << count) - 1);
      // Drop them.
      bitBuffer >>>= count;
      // Recount.
      bitCount -= count;
      // Account for the consumption.
      totalBits += count;
      // Return the value.
      return value;
    }

    // The accuracy log sits in the low nibble of the first byte.
    const tableLog = NextBits(4) + 5;
    // Guard the accuracy limit.
    if ((tableLog > maxTableLog)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: an FSE accuracy log is out of range.");
    }
    // The normalized counts, decoded one symbol at a time.
    const counts = [];
    // The remaining probability mass (it starts one above the table size).
    let remaining = (1 << tableLog) + 1;
    // The value threshold for the variable-width reads.
    let threshold = 1 << tableLog;
    // The bits used by the next read.
    let nbBits = tableLog + 1;
    // Read until the distribution is complete.
    for (;;) {
      // The highest value that still fits the smaller read.
      const max = (2 * threshold - 1) - remaining;
      // The low nbBits-1 bits come first.
      const low = NextBits(nbBits - 1);
      // The decoded field value.
      let value;
      if ((low < max)) {
        // The small value used one fewer bit.
        value = low;
      } else {
        // The next bit completes the wider read.
        const high = NextBits(1);
        // The wide value.
        value = low + (high << (nbBits - 1));
        // Values at or above the threshold fold back.
        if ((value >= threshold)) {
          value -= max;
        }
      }
      // The probability (the field stores value+1).
      const count = value - 1;
      // Store it.
      counts.push(count);
      // Account for its magnitude (a -1 probability counts as one).
      remaining -= (count < 0) ? -count : count;
      // A zero probability is followed by chained two-bit zero-run flags.
      if ((count === 0)) {
        // The run length.
        let run = 0;
        // Read flags until a non-three value ends the chain.
        for (;;) {
          // The next two bits.
          const flag = NextBits(2);
          // Add them to the run.
          run += flag;
          // A three chains another flag.
          if ((flag !== 3)) {
            break;
          }
        }
        // The run of zero-probability symbols.
        for (let i = 0; i < run; i++) {
          // Zero probability.
          counts.push(0);
        }
      }
      // The symbol range is fixed per table kind.
      if ((counts.length > maxSymbol + 1)) {
        // Corruption.
        throw new Error("Corrupt Zstandard stream: an FSE table describes too many symbols.");
      }
      // Shrink the threshold while the remaining mass fits in fewer bits.
      while ((remaining < threshold)) {
        // One bit less.
        nbBits -= 1;
        // Half the threshold.
        threshold >>= 1;
      }
      // The distribution is complete when the mass lands exactly on the table size.
      if ((remaining <= 1)) {
        // Stop reading.
        break;
      }
    }
    // The remaining mass must be exactly one.
    if ((remaining !== 1)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: an FSE distribution does not sum to its accuracy.");
    }
    // The description consumes a whole number of bytes.
    const descriptionBytes = (totalBits + 7) >> 3;
    // Build the table.
    const table = ZstdBuildFseTable(counts, counts.length - 1, tableLog);
    // Return the table and its size.
    return { Table: table, Bytes: descriptionBytes };
  }

  // Decode the FSE-compressed series of Huffman weights (two interleaved states sharing one table).
  function ZstdReadFseWeights(blob) {
    // The table description is a forward bitstream at the blob's start.
    const tableInfo = ZstdReadFseTable(blob, 0, 11, 6);
    // The weight stream is the blob's remainder, read backwards.
    const reader = ZstdBitReader(blob.subarray(tableInfo.Bytes));
    // The decoded weight values.
    const weights = [];
    // The first state covers the even-indexed weights.
    let state1 = reader.ReadBits(tableInfo.Table.TableLog);
    // The second state covers the odd-indexed weights.
    let state2 = reader.ReadBits(tableInfo.Table.TableLog);
    // Truncated initial states are corruption (two weights are the minimum).
    if ((reader.IsOverrun())) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: the Huffman weight stream is truncated.");
    }
    // Alternate the states until the bitstream runs past its start, then close with the final symbol.
    for (;;) {
      // The even-indexed weight.
      weights.push(tableInfo.Table.Symbol[state1]);
      // Update the first state.
      state1 = tableInfo.Table.Base[state1] + reader.ReadBits(tableInfo.Table.Bits[state1]);
      // An overrun closes with the second state's final symbol.
      if ((reader.IsOverrun())) {
        // The odd-indexed final weight.
        weights.push(tableInfo.Table.Symbol[state2]);
        // Done.
        break;
      }
      // The odd-indexed weight.
      weights.push(tableInfo.Table.Symbol[state2]);
      // Update the second state.
      state2 = tableInfo.Table.Base[state2] + reader.ReadBits(tableInfo.Table.Bits[state2]);
      // An overrun closes with the first state's next symbol.
      if ((reader.IsOverrun())) {
        // The even-indexed final weight.
        weights.push(tableInfo.Table.Symbol[state1]);
        // Done.
        break;
      }
      // The series caps at 255 weights.
      if ((weights.length >= 255)) {
        // Corruption.
        throw new Error("Corrupt Zstandard stream: too many Huffman weights were decoded.");
      }
    }
    // Return the decoded series.
    return weights;
  }

  // Build the Huffman decoding table from the stored weights (the last symbol's weight completes
  // the power-of-two mass, and the canonical codes run from the lowest weight upward).
  function ZstdBuildHuffmanTable(storedWeights) {
    // The probability mass of the stored weights.
    let mass = 0;
    for (const weight of storedWeights) {
      // Weights above eleven would exceed the maximum code length.
      if ((weight > 11)) {
        // Corruption.
        throw new Error("Corrupt Zstandard stream: a Huffman weight is out of range.");
      }
      // Add the symbol's share.
      if ((weight > 0)) {
        mass += 1 << (weight - 1);
      }
    }
    // The next power of two strictly above the mass is the tree's depth.
    let maxBits = 0;
    while ((mass >= (1 << maxBits))) {
      maxBits += 1;
    }
    // The maximum code length is eleven bits.
    if ((maxBits > 11)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: the Huffman tree is too deep.");
    }
    // The completion gap left for the final symbol.
    const gap = (1 << maxBits) - mass;
    // The gap must be exactly one share (a zero gap would mean an absent final symbol).
    if ((gap === 0) || ((gap & (gap - 1)) !== 0)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: the Huffman weights do not complete a power of two.");
    }
    // The final symbol's weight (log2 of the gap plus one).
    let gapLog = 0;
    while ((gap > (1 << gapLog))) {
      gapLog += 1;
    }
    // The full weight list with the implied final symbol appended.
    const weights = storedWeights.slice();
    weights.push(gapLog + 1);
    // The tree needs at least two present symbols and at least one weight of one.
    let present = 0;
    let hasOne = false;
    for (const weight of weights) {
      // Count the present symbols.
      if ((weight > 0)) {
        present += 1;
        if ((weight === 1)) {
          hasOne = true;
        }
      }
    }
    // Degenerate trees are corruption.
    if ((present < 2) || (!hasOne)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: the Huffman tree is degenerate.");
    }
    // The present symbols sorted by weight, then natural order (longest codes first).
    const order = [];
    for (let symbol = 0; symbol < weights.length; symbol++) {
      // Absent symbols are skipped.
      if ((weights[symbol] > 0)) {
        // Record the symbol with its code length.
        order.push({ Symbol: symbol, Weight: weights[symbol], Bits: maxBits + 1 - weights[symbol] });
      }
    }
    // Sort by weight ascending (code length descending), symbol ascending on ties.
    order.sort((a, b) => (a.Weight - b.Weight) || (a.Symbol - b.Symbol));
    // Assign the canonical prefix codes in ascending order.
    let code = 0;
    // The previous code's length.
    let previousBits = 0;
    for (let i = 0; i < order.length; i++) {
      // The entry under assignment.
      const entry = order[i];
      // The first symbol starts at code zero.
      if ((i > 0)) {
        // Step past the previous code.
        code += 1;
        // Shorter codes drop the low bits of the gap.
        if ((entry.Bits < previousBits)) {
          // Shift the running code down.
          code = code >>> (previousBits - entry.Bits);
        }
      }
      // Record the code.
      entry.Code = code;
      // Remember the length.
      previousBits = entry.Bits;
    }
    // The lookup table indexed by the next maxBits bits.
    const lookupSymbols = new Uint8Array(1 << maxBits);
    const lookupBits = new Uint8Array(1 << maxBits);
    for (const entry of order) {
      // This code's table span.
      const span = 1 << (maxBits - entry.Bits);
      // The span's first index.
      const start = entry.Code << (maxBits - entry.Bits);
      // Fill the span.
      for (let v = start; v < start + span; v++) {
        lookupSymbols[v] = entry.Symbol;
        lookupBits[v] = entry.Bits;
      }
    }
    // Return the table.
    return { MaxBits: maxBits, Symbol: lookupSymbols, Bits: lookupBits };
  }

  // Decode one Huffman-coded stream into exactly count bytes.
  function ZstdDecodeHuffmanStream(stream, huffman, count) {
    // The backwards reader over the stream.
    const reader = ZstdBitReader(stream);
    // The decoded literals.
    const out = new Uint8Array(count);
    // Decode count symbols.
    for (let i = 0; i < count; i++) {
      // Peek the maximum code length (zero padding near the stream's start).
      const peek = reader.PeekBits(huffman.MaxBits);
      // The entry's symbol.
      const symbol = huffman.Symbol[peek];
      // The entry's code length.
      const codeBits = huffman.Bits[peek];
      // A zero length marks an invalid code.
      if ((codeBits === 0)) {
        // Corruption.
        throw new Error("Corrupt Zstandard stream: an invalid Huffman code was found.");
      }
      // Store the literal.
      out[i] = symbol;
      // Consume the code's bits.
      reader.SkipBits(codeBits);
    }
    // The stream must be consumed exactly.
    if ((!reader.IsComplete())) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: a Huffman stream was not consumed exactly.");
    }
    // Return the literals.
    return out;
  }

  // Decode the literals section of a compressed block; returns the literals and the section's
  // byte length (the frame context's Huffman table is refreshed here for the treeless type).
  function ZstdDecodeLiterals(blockBytes, ctx) {
    // The literals block type sits in the first byte's low two bits.
    const type = blockBytes[0] & 3;
    // The size format sits in the next two bits.
    const sizeFormat = (blockBytes[0] >> 2) & 3;
    // The header read as a little-endian integer (the size fields are bit-packed).
    let headerValue = 0;
    for (let i = 0; i < 5; i++) {
      // Only the header's own bytes contribute (a guard for tiny blocks).
      if ((i < blockBytes.length)) {
        headerValue += blockBytes[i] * Math.pow(2, 8 * i);
      }
    }
    // The regenerated size.
    let regenSize = 0;
    // The compressed size (compressed and treeless literals only).
    let compressedSize = 0;
    // The header's byte length.
    let headerSize = 0;
    // The number of Huffman streams.
    let streamCount = 1;
    if ((type === 0) || (type === 1)) {
      // Raw and RLE literals only carry the regenerated size.
      if ((sizeFormat === 0) || (sizeFormat === 2)) {
        // Five bits in one byte.
        regenSize = blockBytes[0] >> 3;
        // One header byte.
        headerSize = 1;
      } else if ((sizeFormat === 1)) {
        // Twelve bits in two bytes.
        regenSize = (blockBytes[0] >> 4) + (blockBytes[1] << 4);
        // Two header bytes.
        headerSize = 2;
      } else {
        // Twenty bits in three bytes.
        regenSize = (blockBytes[0] >> 4) + (blockBytes[1] << 4) + (blockBytes[2] << 12);
        // Three header bytes.
        headerSize = 3;
      }
    } else {
      // Compressed and treeless literals carry both sizes and the stream count.
      if ((sizeFormat === 0)) {
        // A single stream with ten-bit sizes.
        regenSize = (headerValue >> 4) & 1023;
        compressedSize = (headerValue >> 14) & 1023;
        // Three header bytes.
        headerSize = 3;
      } else if ((sizeFormat === 1)) {
        // Four streams with ten-bit sizes.
        regenSize = (headerValue >> 4) & 1023;
        compressedSize = (headerValue >> 14) & 1023;
        // Three header bytes.
        headerSize = 3;
        // Four streams.
        streamCount = 4;
      } else if ((sizeFormat === 2)) {
        // Four streams with fourteen-bit sizes.
        regenSize = (headerValue >> 4) & 16383;
        compressedSize = (headerValue >> 18) & 16383;
        // Four header bytes.
        headerSize = 4;
        // Four streams.
        streamCount = 4;
      } else {
        // Four streams with eighteen-bit sizes.
        regenSize = (headerValue >> 4) & 262143;
        compressedSize = (headerValue >> 22) & 262143;
        // Five header bytes.
        headerSize = 5;
        // Four streams.
        streamCount = 4;
      }
    }
    // Raw literals copy straight through.
    if ((type === 0)) {
      // The section needs its bytes.
      if ((headerSize + regenSize > blockBytes.length)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: the literals section is truncated.");
      }
      // The literals verbatim.
      return { Bytes: blockBytes.subarray(headerSize, headerSize + regenSize), Size: headerSize + regenSize };
    }
    // RLE literals repeat one byte.
    if ((type === 1)) {
      // The section needs its byte.
      if ((headerSize + 1 > blockBytes.length)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: the literals section is truncated.");
      }
      // The repeated byte.
      const repeated = blockBytes[headerSize];
      // The output.
      const out = new Uint8Array(regenSize);
      // Fill it.
      out.fill(repeated);
      // The section is the header plus the single byte.
      return { Bytes: out, Size: headerSize + 1 };
    }
    // Compressed and treeless literals need the header's payload inside the block.
    if ((headerSize + compressedSize > blockBytes.length)) {
      // Corruption.
      throw new Error("Corrupt Zstandard block: the literals section is truncated.");
    }
    // The Huffman tree description's size (zero for the treeless type).
    let treeSize = 0;
    if ((type === 2)) {
      // The tree header byte follows the literals header.
      const headerByte = blockBytes[headerSize];
      if ((headerByte < 128)) {
        // FSE-compressed weights: the blob is headerByte bytes long.
        const blob = blockBytes.subarray(headerSize + 1, headerSize + 1 + headerByte);
        // Decode the weight series.
        const weights = ZstdReadFseWeights(blob);
        // Build and remember the table.
        ctx.Huffman = ZstdBuildHuffmanTable(weights);
        // The tree description is the header byte plus the blob.
        treeSize = 1 + headerByte;
      } else {
        // Directly represented weights: nibble pairs, high nibble first.
        const weightCount = headerByte - 127;
        // The nibbles occupy whole bytes.
        const nibbleBytes = (weightCount + 1) >> 1;
        // The tree description must fit.
        if ((headerSize + 1 + nibbleBytes > blockBytes.length)) {
          // Corruption.
          throw new Error("Corrupt Zstandard block: the Huffman tree description is truncated.");
        }
        // The decoded weights.
        const weights = [];
        for (let i = 0; i < weightCount; i++) {
          // The owning byte.
          const weightByte = blockBytes[headerSize + 1 + (i >> 1)];
          // Even indices take the high nibble.
          weights.push((i & 1) === 0 ? (weightByte >> 4) : (weightByte & 15));
        }
        // Build and remember the table.
        ctx.Huffman = ZstdBuildHuffmanTable(weights);
        // The tree description is the header byte plus the nibbles.
        treeSize = 1 + nibbleBytes;
      }
    } else {
      // Treeless literals reuse the frame's current tree.
      if ((!ctx.Huffman)) {
        // An honest corruption message.
        throw new Error("Corrupt Zstandard block: treeless literals appear before any Huffman tree.");
      }
    }
    // A single stream decodes straight through.
    if ((streamCount === 1)) {
      // The stream is the compressed payload's remainder.
      const stream = blockBytes.subarray(headerSize + treeSize, headerSize + compressedSize);
      // Decode the literals.
      const literals = ZstdDecodeHuffmanStream(stream, ctx.Huffman, regenSize);
      // The section is the header plus the whole compressed payload.
      return { Bytes: literals, Size: headerSize + compressedSize };
    }
    // Four streams sit behind a six-byte jump table.
    const jumpTableStart = headerSize + treeSize;
    // The jump table must fit.
    if ((jumpTableStart + 6 > blockBytes.length)) {
      // Corruption.
      throw new Error("Corrupt Zstandard block: the literals jump table is truncated.");
    }
    // The compressed sizes of the first three streams.
    const stream1 = ReadU16(blockBytes, jumpTableStart);
    const stream2 = ReadU16(blockBytes, jumpTableStart + 2);
    const stream3 = ReadU16(blockBytes, jumpTableStart + 4);
    // The streams' total size (the compressed size minus the tree description).
    const streamsTotal = compressedSize - treeSize;
    // The fourth stream is the remainder.
    const stream4 = streamsTotal - 6 - stream1 - stream2 - stream3;
    // The fourth stream is necessarily at least one byte.
    if ((stream4 < 1)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: the literals jump table is inconsistent.");
    }
    // The per-stream regenerated sizes (the last stream carries the remainder).
    const segmentSize = (regenSize + 3) >> 2;
    const lastSize = regenSize - 3 * segmentSize;
    // The stream cursor, starting after the jump table.
    let cursor = jumpTableStart + 6;
    // The decoded stream parts.
    const parts = [];
    // The per-stream compressed and regenerated sizes.
    const compressedSizes = [stream1, stream2, stream3, stream4];
    const regeneratedSizes = [segmentSize, segmentSize, segmentSize, lastSize];
    for (let i = 0; i < 4; i++) {
      // This stream must fit.
      if ((cursor + compressedSizes[i] > blockBytes.length)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: a Huffman stream is truncated.");
      }
      // The stream's bytes.
      const stream = blockBytes.subarray(cursor, cursor + compressedSizes[i]);
      // Empty regenerated sizes decode to nothing.
      if ((regeneratedSizes[i] > 0)) {
        // Decode this stream.
        parts.push(ZstdDecodeHuffmanStream(stream, ctx.Huffman, regeneratedSizes[i]));
      }
      // Advance past it.
      cursor += compressedSizes[i];
    }
    // The concatenated literals.
    const literals = new Uint8Array(regenSize);
    // The write cursor.
    let writeCursor = 0;
    for (const part of parts) {
      // Copy the part.
      literals.set(part, writeCursor);
      // Advance.
      writeCursor += part.length;
    }
    // The section is the header plus the whole compressed payload.
    return { Bytes: literals, Size: headerSize + compressedSize };
  }

  // Load one sequence table per its compression mode; returns the table and the advanced cursor.
    // The EXACT predefined table transcribed from the reference implementation's static
  // default distribution (a naive rebuild from the published distribution does NOT reproduce
  // this row layout - the reference ships the finished table as constants).
  const ZstdPredefinedLitLenTable = { TableSize: 64, TableLog: 6, Symbol: new Int32Array([0,0,1,3,4,6,7,9,10,12,14,16,18,19,21,22,24,25,26,27,29,31,0,1,2,4,5,7,8,10,11,13,16,17,19,20,22,23,25,25,26,28,30,0,1,2,3,5,6,8,9,11,12,15,17,18,20,21,23,24,35,34,33,32]), Bits: new Int32Array([4,4,5,5,5,5,5,5,5,5,6,5,5,5,5,5,5,5,5,6,6,6,4,4,5,5,5,5,5,5,5,6,5,5,5,5,5,5,4,4,5,6,6,4,4,5,5,5,5,5,5,5,5,6,5,5,5,5,5,5,6,6,6,6]), Base: new Int32Array([0,16,32,0,0,0,0,0,0,0,0,0,0,0,0,0,0,32,0,0,0,0,32,0,0,32,0,32,0,32,0,0,32,0,32,0,32,0,0,16,32,0,0,48,16,32,32,32,32,32,32,32,32,0,32,32,32,32,32,32,0,0,0,0]) };
  // The EXACT predefined table transcribed from the reference implementation's static
  // default distribution (a naive rebuild from the published distribution does NOT reproduce
  // this row layout - the reference ships the finished table as constants).
  const ZstdPredefinedOffsetTable = { TableSize: 32, TableLog: 5, Symbol: new Int32Array([0,6,9,15,21,3,7,12,18,23,5,8,14,20,2,7,11,17,22,4,8,13,19,1,6,10,16,28,27,26,25,24]), Bits: new Int32Array([5,4,5,5,5,5,4,5,5,5,5,4,5,5,5,4,5,5,5,5,4,5,5,5,4,5,5,5,5,5,5,5]), Base: new Int32Array([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,16,0,0,0,0,16,0,0,0,16,0,0,0,0,0,0,0]) };
  // The EXACT predefined table transcribed from the reference implementation's static
  // default distribution (a naive rebuild from the published distribution does NOT reproduce
  // this row layout - the reference ships the finished table as constants).
  const ZstdPredefinedMatchLenTable = { TableSize: 64, TableLog: 6, Symbol: new Int32Array([0,1,2,3,5,6,8,10,13,16,19,22,25,28,31,33,35,37,39,41,43,45,1,2,3,4,6,7,9,12,15,18,21,24,27,30,32,34,36,38,40,42,44,1,1,2,4,5,7,8,11,14,17,20,23,26,29,52,51,50,49,48,47,46]), Bits: new Int32Array([6,4,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,4,4,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,4,4,4,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6,6,6,6]), Base: new Int32Array([0,0,32,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,16,0,32,0,32,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,32,48,16,32,32,32,32,0,0,0,0,0,0,0,0,0,0,0,0,0,0]) };

  function ZstdLoadSequenceTable(sectionBytes, position, mode, current, predefined, maxSymbol, maxLog, what) {
    // The predefined distribution table.
    if ((mode === 0)) {
      // The shared constant table.
      return { Table: predefined, Position: position };
    }
    // The RLE mode: one byte holds the only symbol.
    if ((mode === 1)) {
      // The symbol byte must fit.
      if ((position >= sectionBytes.length)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: an RLE table description is truncated.");
      }
      // The repeated symbol.
      const symbol = sectionBytes[position];
      // The degenerate one-state table (a zero-log table reads no bits).
      const table = { TableSize: 1, TableLog: 0, Symbol: [symbol], Bits: [0], Base: [0] };
      // Advance past the byte.
      return { Table: table, Position: position + 1 };
    }
    // The FSE-compressed mode: the distribution description follows.
    if ((mode === 2)) {
      // Read the table description.
      const info = ZstdReadFseTable(sectionBytes, position, maxSymbol, maxLog);
      // The table and the bytes it consumed.
      return { Table: info.Table, Position: position + info.Bytes };
    }
    // The repeat mode reuses the previous table.
    if ((!current)) {
      // Corruption (a dictionary would be needed to satisfy it).
      throw new Error("Corrupt Zstandard block: " + what + " repeat mode appears before any table.");
    }
    // Reuse the current table.
    return { Table: current, Position: position };
  }

  // Decode the sequences section into the list of sequences; the frame context's tables are
  // refreshed per the compression modes for the next block's repeat mode.
  function ZstdDecodeSequences(sectionBytes, ctx) {
    // The number of sequences uses a variable-width field.
    const byte0 = sectionBytes[0];
    // The count.
    let count = byte0;
    // The section cursor.
    let position = 1;
    if ((byte0 > 127)) {
      // The wide forms.
      if ((byte0 === 255)) {
        // The widest form: two more bytes plus 0x7F00.
        count = sectionBytes[1] + (sectionBytes[2] << 8) + 0x7F00;
        // Three bytes total.
        position = 3;
      } else {
        // The middle form: one more byte.
        count = ((byte0 - 0x80) << 8) + sectionBytes[1];
        // Two bytes total.
        position = 2;
      }
    }
    // Zero sequences mean the literals stand alone.
    if ((count === 0)) {
      // Nothing more to read.
      return [];
    }
    // The symbol compression modes byte.
    const modes = sectionBytes[position];
    // Advance past it.
    position += 1;
    // The mode slices (literals lengths, offsets, match lengths; the low bits are reserved).
    const litLenMode = (modes >>> 6) & 3;
    const offsetMode = (modes >>> 4) & 3;
    const matchLenMode = (modes >>> 2) & 3;
    const reserved = modes & 3;
    // The reserved bits must be zero.
    if ((reserved !== 0)) {
      // Corruption.
      throw new Error("Corrupt Zstandard block: the sequence header uses reserved bits.");
    }
    // The literals-length table loads first.
    const litLen = ZstdLoadSequenceTable(sectionBytes, position, litLenMode, ctx.LitLenTable, ZstdPredefinedLitLenTable, 35, 9, "The literals-length");
    // The offset table follows.
    const offsets = ZstdLoadSequenceTable(sectionBytes, litLen.Position, offsetMode, ctx.OffsetTable, ZstdPredefinedOffsetTable, 31, 8, "The offset");
    // The match-length table loads last.
    const matchLens = ZstdLoadSequenceTable(sectionBytes, offsets.Position, matchLenMode, ctx.MatchLenTable, ZstdPredefinedMatchLenTable, 52, 9, "The match-length");
    // Publish the tables into the frame context (repeat mode reuses them next block).
    ctx.LitLenTable = litLen.Table;
    ctx.OffsetTable = offsets.Table;
    ctx.MatchLenTable = matchLens.Table;
    // The bitstream is the section's remainder.
    const reader = ZstdBitReader(sectionBytes.subarray(matchLens.Position));
    // The initial states: literals length first, then offset, then match length.
    let litLenState = reader.ReadBits(litLen.Table.TableLog);
    let offsetState = reader.ReadBits(offsets.Table.TableLog);
    let matchLenState = reader.ReadBits(matchLens.Table.TableLog);
    // The decoded sequences.
    const sequences = [];
    // Decode every sequence.
    for (let i = 0; i < count; i++) {
      // The symbol codes come from the current states.
      const litLenCode = litLen.Table.Symbol[litLenState];
      const offsetCode = offsets.Table.Symbol[offsetState];
      const matchLenCode = matchLens.Table.Symbol[matchLenState];
      // Guard the code ranges.
      if ((litLenCode > 35) || (matchLenCode > 52) || (offsetCode > 31)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: a sequence code is out of range.");
      }
      // The offset value: the code's own bits follow, little-endian.
      const offsetValue = Math.pow(2, offsetCode) + reader.ReadBits(offsetCode);
      // The match length: baseline plus extra bits.
      const matchLength = ZstdMatchLenBases[matchLenCode] + reader.ReadBits(ZstdMatchLenExtras[matchLenCode]);
      // The literals length: baseline plus extra bits.
      const literalsLength = ZstdLitLenBases[litLenCode] + reader.ReadBits(ZstdLitLenExtras[litLenCode]);
      // Store the sequence.
      sequences.push({ LiteralsLength: literalsLength, OffsetValue: offsetValue, MatchLength: matchLength });
      // The states update between sequences (all but after the final one).
      if ((i < count - 1)) {
        // The literals-length state first.
        litLenState = litLen.Table.Base[litLenState] + reader.ReadBits(litLen.Table.Bits[litLenState]);
        // Then the match-length state.
        matchLenState = matchLens.Table.Base[matchLenState] + reader.ReadBits(matchLens.Table.Bits[matchLenState]);
        // Then the offset state.
        offsetState = offsets.Table.Base[offsetState] + reader.ReadBits(offsets.Table.Bits[offsetState]);
      }
    }
    // The bitstream must be consumed exactly.
    if ((!reader.IsComplete())) {
      // Corruption.
      throw new Error("Corrupt Zstandard block: the sequence bitstream was not consumed exactly.");
    }
    // Return the sequences.
    return sequences;
  }

  // Resolve a sequence's offset through the repeat-offset rules and update the history.
  function ZstdResolveOffset(sequence, ctx) {
    // A literal offset (values above three) shifts the whole history back one slot.
    if ((sequence.OffsetValue > 3)) {
      // The real offset.
      const offset = sequence.OffsetValue - 3;
      // Shift the history.
      ctx.Rep3 = ctx.Rep2;
      ctx.Rep2 = ctx.Rep1;
      ctx.Rep1 = offset;
      // Return it.
      return offset;
    }
    // Repeat codes shift by one when the sequence carries no literals.
    const selector = sequence.OffsetValue + ((sequence.LiteralsLength === 0) ? 1 : 0);
    // The first repeat offset.
    if ((selector === 1)) {
      // The most recent offset, unchanged.
      return ctx.Rep1;
    }
    // The second repeat offset swaps into the lead.
    if ((selector === 2)) {
      // The offset in use.
      const offset = ctx.Rep2;
      // Swap it with the lead.
      ctx.Rep2 = ctx.Rep1;
      ctx.Rep1 = offset;
      // Return it.
      return offset;
    }
    // The third repeat offset rotates to the lead.
    if ((selector === 3)) {
      // The offset in use.
      const offset = ctx.Rep3;
      // Rotate the history.
      ctx.Rep3 = ctx.Rep2;
      ctx.Rep2 = ctx.Rep1;
      ctx.Rep1 = offset;
      // Return it.
      return offset;
    }
    // The remaining case (code three with no literals) is the lead minus one.
    const offset = ctx.Rep1 - 1;
    // Zero would reach before the frame's start.
    if ((offset < 1)) {
      // Corruption.
      throw new Error("Corrupt Zstandard stream: a repeat offset underflows.");
    }
    // It enters the history like a literal offset.
    ctx.Rep3 = ctx.Rep2;
    ctx.Rep2 = ctx.Rep1;
    ctx.Rep1 = offset;
    // Return it.
    return offset;
  }

  // A growable output buffer for one Zstandard frame.
  function ZstdOutput(initialCapacity) {
    // Allocate at least one kilobyte so tiny frames still work.
    let buffer = new Uint8Array(Math.max(1024, initialCapacity));
    // The bytes written so far.
    let length = 0;

    // Grow the buffer until it can hold the extra bytes.
    function EnsureRoom(extra) {
      // Enough room needs no growth.
      if ((length + extra <= buffer.length)) {
        // Done.
        return;
      }
      // The new capacity doubles until it fits (never below one kilobyte).
      let capacity = Math.max(1024, buffer.length * 2);
      while ((capacity < length + extra)) {
        capacity *= 2;
      }
      // Swap in the bigger buffer.
      const grown = new Uint8Array(capacity);
      grown.set(buffer.subarray(0, length));
      buffer = grown;
    }

    // Append a range of bytes from a source array.
    function AppendBytes(source, offset, count) {
      // Ensure capacity first.
      EnsureRoom(count);
      // Copy the range.
      buffer.set(source.subarray(offset, offset + count), length);
      // Advance.
      length += count;
    }

    // Append one repeated byte.
    function AppendRepeated(byteValue, count) {
      // Ensure capacity first.
      EnsureRoom(count);
      // Fill the span.
      buffer.fill(byteValue, length, length + count);
      // Advance.
      length += count;
    }

    // Copy a match from offset bytes back (overlapping matches repeat correctly).
    function CopyMatch(offset, matchLength) {
      // Guard the offset against reading before the frame's start.
      if ((offset > length)) {
        // Corruption (a dictionary would be needed to satisfy it).
        throw new Error("Corrupt Zstandard stream: a match offset reaches before the start of the frame.");
      }
      // Ensure capacity first.
      EnsureRoom(matchLength);
      // Copy byte by byte: an overlapping match (offset smaller than the length) repeats the
      // just-written bytes by construction, which a block copy (copyWithin) silently breaks —
      // it would read the not-yet-written (zero) tail of the span instead of the repetition.
      for (let i = 0; i < matchLength; i += 1) {
        // Copy one byte from the offset source.
        buffer[length + i] = buffer[length - offset + i];
      }
      // Advance.
      length += matchLength;
    }

    // The number of bytes written.
    function Length() {
      // Expose it.
      return length;
    }

    // The exact output view.
    function Final() {
      // The used region only.
      return buffer.subarray(0, length);
    }

    // Expose the operations.
    return { AppendBytes, AppendRepeated, CopyMatch, Length, Final };
  }

  // Decode one compressed block: literals, sequences, then the sequence execution.
  function ZstdDecodeCompressedBlock(blockBytes, out, ctx, windowSize) {
    // The literals section.
    const literalsInfo = ZstdDecodeLiterals(blockBytes, ctx);
    // The sequences section is the block's remainder.
    const sequences = ZstdDecodeSequences(blockBytes.subarray(literalsInfo.Size), ctx);
    // The literals.
    const literals = literalsInfo.Bytes;
    // The literals cursor.
    let litPos = 0;
    // The block's starting length (for the per-block size guard).
    const blockStart = out.Length();
    // Execute every sequence.
    for (const sequence of sequences) {
      // Guard the literals length.
      if ((litPos + sequence.LiteralsLength > literals.length)) {
        // Corruption.
        throw new Error("Corrupt Zstandard block: a sequence reads past the literals.");
      }
      // Copy the sequence's literals.
      out.AppendBytes(literals, litPos, sequence.LiteralsLength);
      // Advance the cursor.
      litPos += sequence.LiteralsLength;
      // Resolve the offset (the repeat rules update the history).
      const offset = ZstdResolveOffset(sequence, ctx);
      // Guard the offset against the frame's window.
      if ((offset > windowSize)) {
        // Corruption.
        throw new Error("Corrupt Zstandard stream: a match offset exceeds the frame window.");
      }
      // Copy the match.
      out.CopyMatch(offset, sequence.MatchLength);
    }
    // Leftover literals append verbatim.
    out.AppendBytes(literals, litPos, literals.length - litPos);
    // The block's decompressed size must respect the block maximum.
    const blockMaximum = Math.min(windowSize, 131072);
    if ((out.Length() - blockStart > blockMaximum)) {
      // Corruption.
      throw new Error("Corrupt Zstandard block: the decompressed block exceeds the block maximum.");
    }
  }

  // The xxHash64 prime constants (BigInt keeps the 64-bit arithmetic exact).
  const XxP1 = 0x9e3779b185ebca87n;
  const XxP2 = 0xc2b2ae3d27d4eb4fn;
  const XxP3 = 0x165667b19e3779f9n;
  const XxP4 = 0x85ebca77c2b2ae63n;
  const XxP5 = 0x27d4eb2f165667c5n;
  // The 64-bit mask.
  const XxMask64 = 0xffffffffffffffffn;

  // Rotate a 64-bit BigInt value left by the given count.
  function XxRotateLeft(value, count) {
    // The rotated-off high bits re-enter at the bottom.
    return ((value << BigInt(count)) | (value >> BigInt(64 - count))) & XxMask64;
  }

  // Read one little-endian 64-bit BigInt from the bytes at the offset.
  function XxRead64(bytes, offset) {
    // Compose the eight bytes.
    let value = 0n;
    for (let i = 7; i >= 0; i--) {
      // Shift each byte into place.
      value = (value << 8n) | BigInt(bytes[offset + i]);
    }
    // Return it.
    return value;
  }

  // Compute the xxHash64 digest of a byte array (seed zero); returns the low 32 bits, which is
  // the value the Zstandard content checksum stores.
  function ZstdXxh64(bytes) {
    // The input length.
    const length = bytes.length;
    // The four accumulator lanes for inputs of thirty-two bytes or more.
    let v1 = 0n;
    let v2 = 0n;
    let v3 = 0n;
    let v4 = 0n;
    // The running digest.
    let h = 0n;
    // The cursor.
    let position = 0;
    // Big inputs process four lanes of eight bytes.
    if ((length >= 32)) {
      // Seed the lanes.
      v1 = XxP1 + XxP2;
      v2 = XxP2;
      v3 = 0n;
      v4 = 0n - XxP1;
      // Process whole 32-byte stripes.
      while ((length - position >= 32)) {
        // Round each lane over its eight-byte slice.
        v1 = (XxRotateLeft((v1 + XxRead64(bytes, position) * XxP2) & XxMask64, 31) * XxP1) & XxMask64;
        v2 = (XxRotateLeft((v2 + XxRead64(bytes, position + 8) * XxP2) & XxMask64, 31) * XxP1) & XxMask64;
        v3 = (XxRotateLeft((v3 + XxRead64(bytes, position + 16) * XxP2) & XxMask64, 31) * XxP1) & XxMask64;
        v4 = (XxRotateLeft((v4 + XxRead64(bytes, position + 24) * XxP2) & XxMask64, 31) * XxP1) & XxMask64;
        // Advance a stripe.
        position += 32;
      }
      // Merge the lanes.
      h = (XxRotateLeft(v1, 1) + XxRotateLeft(v2, 7) + XxRotateLeft(v3, 12) + XxRotateLeft(v4, 18)) & XxMask64;
      // The merge rounds fold each lane in.
      for (const lane of [v1, v2, v3, v4]) {
        // One merge round.
        h = (((h ^ (XxRotateLeft((lane * XxP2) & XxMask64, 31) * XxP1 & XxMask64)) * XxP1) + XxP4) & XxMask64;
      }
    } else {
      // Small inputs start from the prime-five seed.
      h = XxP5;
    }
    // Add the length.
    h = (h + BigInt(length)) & XxMask64;
    // Eight-byte tails.
    while ((length - position >= 8)) {
      // The tail word's lane round.
      const k = (XxRotateLeft((XxRead64(bytes, position) * XxP2) & XxMask64, 31) * XxP1) & XxMask64;
      // Fold it in.
      h = (XxRotateLeft((h ^ k) & XxMask64, 27) * XxP1 + XxP4) & XxMask64;
      // Advance.
      position += 8;
    }
    // Four-byte tails.
    if ((length - position >= 4)) {
      // Read the 32-bit word little-endian (the shift composes unsigned through >>> 0).
      const word = BigInt((bytes[position] | (bytes[position + 1] << 8) | (bytes[position + 2] << 16) | (bytes[position + 3] << 24)) >>> 0);
      // Fold it in.
      h = (XxRotateLeft((h ^ (word * XxP1)) & XxMask64, 23) * XxP2 + XxP3) & XxMask64;
      // Advance.
      position += 4;
    }
    // Byte tails.
    while ((position < length)) {
      // Fold one byte in.
      h = (XxRotateLeft((h ^ (BigInt(bytes[position]) * XxP5)) & XxMask64, 11) * XxP1) & XxMask64;
      // Advance.
      position += 1;
    }
    // The avalanche.
    h = h ^ (h >> 33n);
    h = (h * XxP2) & XxMask64;
    h = h ^ (h >> 29n);
    h = (h * XxP3) & XxMask64;
    h = h ^ (h >> 32n);
    // The Zstandard content checksum keeps the low 32 bits.
    return Number(h & 0xffffffffn);
  }

  // Decode one Zstandard frame starting at the given position; appends its output to the list
  // and returns the position just past the frame.
  function ZstdDecodeFrame(payload, start, frameOutputs) {
    // The frame header descriptor byte follows the magic number.
    const descriptor = payload[start + 4];
    // The content-size flag.
    const fcsFlag = descriptor >>> 6;
    // The single-segment flag.
    const singleSegment = ((descriptor >>> 5) & 1) !== 0;
    // The reserved bit.
    const reservedBit = ((descriptor >>> 3) & 1) !== 0;
    // The content-checksum flag.
    const checksumFlag = ((descriptor >>> 2) & 1) !== 0;
    // The dictionary-id flag.
    const dictionaryFlag = descriptor & 3;
    // The reserved bit must be clear.
    if ((reservedBit)) {
      // An honest format error.
      throw new Error("Corrupt Zstandard frame: the reserved header bit is set.");
    }
    // The cursor after the descriptor.
    let position = start + 5;
    // The window size (the single-segment variant derives it from the content size).
    let windowSize = 0;
    // The optional window descriptor byte.
    if ((!singleSegment)) {
      // The descriptor byte must exist.
      if ((position >= payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: the window descriptor is missing.");
      }
      // The exponent and mantissa.
      const exponent = payload[position] >>> 3;
      const mantissa = payload[position] & 7;
      // The window size per the specification's formulas.
      const windowBase = Math.pow(2, 10 + exponent);
      windowSize = windowBase + (windowBase / 8) * mantissa;
      // Advance past it.
      position += 1;
    }
    // The optional dictionary id.
    if ((dictionaryFlag !== 0)) {
      // The dictionary id's size in bytes.
      const dictionaryIdSize = (dictionaryFlag === 1) ? 1 : (dictionaryFlag === 2 ? 2 : 4);
      // The id must fit.
      if ((position + dictionaryIdSize > payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: the dictionary id is truncated.");
      }
      // Read the id little-endian (its value decides the refusal below).
      let dictionaryId = 0;
      for (let i = 0; i < dictionaryIdSize; i++) {
        dictionaryId += payload[position + i] * Math.pow(2, 8 * i);
      }
      // A dictionary is a hard refusal (Floatam decodes standalone frames only).
      if ((dictionaryId !== 0)) {
        // The honest limitation.
        throw new Error("This Zstandard frame requires a dictionary, which Floatam does not support.");
      }
      // Advance past it.
      position += dictionaryIdSize;
    }
    // The content-size field's length in bytes.
    const fcsSize = (fcsFlag === 0) ? (singleSegment ? 1 : 0) : (fcsFlag === 1 ? 2 : (fcsFlag === 2 ? 4 : 8));
    // The frame content size (unknown when the field is absent).
    let contentSize = -1;
    if ((fcsSize > 0)) {
      // The field must fit.
      if ((position + fcsSize > payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: the content size field is truncated.");
      }
      // Read it little-endian (two-byte fields carry the value plus 256).
      contentSize = 0;
      for (let i = 0; i < fcsSize; i++) {
        contentSize += payload[position + i] * Math.pow(2, 8 * i);
      }
      if ((fcsSize === 2)) {
        contentSize += 256;
      }
      // Advance past it.
      position += fcsSize;
    }
    // The single-segment window is the content size itself.
    if ((singleSegment)) {
      // The size is mandatory in this variant.
      if ((contentSize === -1)) {
        // An honest format error.
        throw new Error("Corrupt Zstandard frame: a single-segment frame lacks its content size.");
      }
      windowSize = contentSize;
    }
    // The frame context: repeat offsets and entropy tables persist across its blocks.
    const ctx = { Rep1: 1, Rep2: 4, Rep3: 8, Huffman: null, LitLenTable: null, OffsetTable: null, MatchLenTable: null };
    // The frame's output buffer.
    const out = ZstdOutput(contentSize === -1 ? 131072 : contentSize);
    // Walk the blocks until the last-block flag.
    let isLast = false;
    while ((!isLast)) {
      // A block header is three bytes.
      if ((position + 3 > payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: a block header is truncated.");
      }
      // The raw 24-bit header, little-endian.
      const header = payload[position] | (payload[position + 1] << 8) | (payload[position + 2] << 16);
      // The last-block flag.
      isLast = (header & 1) !== 0;
      // The block type.
      const blockType = (header >>> 1) & 3;
      // The block size (the repetition count for RLE blocks).
      const blockSize = header >>> 3;
      // Advance past the header.
      position += 3;
      // The block content must fit (RLE content is a single byte).
      if ((position + (blockType === 1 ? 1 : blockSize) > payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: a block is truncated.");
      }
      // Dispatch on the block type.
      if ((blockType === 0)) {
        // A raw block copies its content verbatim.
        out.AppendBytes(payload, position, blockSize);
      } else if ((blockType === 1)) {
        // An RLE block repeats one byte blockSize times.
        out.AppendRepeated(payload[position], blockSize);
      } else if ((blockType === 2)) {
        // A compressed block decodes through literals and sequences.
        ZstdDecodeCompressedBlock(payload.subarray(position, position + blockSize), out, ctx, windowSize);
      } else {
        // The reserved block type is corruption.
        throw new Error("Corrupt Zstandard frame: a reserved block type was found.");
      }
      // Advance past the content.
      position += (blockType === 1) ? 1 : blockSize;
    }
    // The declared content size must match the decoded output.
    if ((contentSize !== -1) && (out.Length() !== contentSize)) {
      // Corruption.
      throw new Error("Corrupt Zstandard frame: the decoded content does not match the declared size.");
    }
    // The optional content checksum verifies the whole frame.
    if ((checksumFlag)) {
      // The four checksum bytes must fit.
      if ((position + 4 > payload.length)) {
        // Truncated.
        throw new Error("Corrupt Zstandard frame: the content checksum is truncated.");
      }
      // The stored checksum (little-endian).
      const stored = ReadU32(payload, position);
      // Advance past it.
      position += 4;
      // The computed xxHash64 digest's low 32 bits.
      const computed = ZstdXxh64(out.Final());
      // A mismatch is corruption.
      if ((stored !== computed)) {
        // Corruption.
        throw new Error("Corrupt Zstandard frame: the content checksum does not match.");
      }
    }
    // Stash the frame's output.
    frameOutputs.push(out.Final());
    // Return the position past this frame.
    return position;
  }

  // Decode a Zstandard payload (one or more concatenated frames, skippable frames included)
  // into its decompressed bytes.
  function DecodeZstd(payload) {
    // Guard an empty payload.
    if ((payload.length === 0)) {
      // An honest format error.
      throw new Error("Corrupt Zstandard stream: the payload is empty.");
    }
    // The decoded outputs of every frame in the payload.
    const frameOutputs = [];
    // The byte cursor over the payload.
    let position = 0;
    // Decode until the payload is fully consumed.
    while ((position < payload.length)) {
      // A frame needs at least the magic number.
      if ((position + 4 > payload.length)) {
        // An honest error.
        throw new Error("Corrupt Zstandard stream: trailing bytes after the last frame.");
      }
      // The frame magic.
      const magic = ReadU32(payload, position);
      // Skippable frames (magic 0x184D2A50..0x184D2A5F) are skipped verbatim.
      if ((magic >= 0x184d2a50) && (magic <= 0x184d2a5f)) {
        // The skippable frame header is eight bytes.
        if ((position + 8 > payload.length)) {
          // Truncated.
          throw new Error("Corrupt Zstandard stream: a skippable frame header is truncated.");
        }
        // The user-data size.
        const skipSize = ReadU32(payload, position + 4);
        // The whole skippable frame must fit.
        if ((position + 8 + skipSize > payload.length)) {
          // Truncated.
          throw new Error("Corrupt Zstandard stream: a skippable frame is truncated.");
        }
        // Advance over it.
        position += 8 + skipSize;
        // Continue with the next frame.
        continue;
      }
      // Only the Zstandard magic is left.
      if ((magic !== 0xfd2fb528)) {
        // An honest format error.
        throw new Error("Corrupt Zstandard stream: the magic number is missing.");
      }
      // Decode this frame and advance past it.
      position = ZstdDecodeFrame(payload, position, frameOutputs);
    }
    // The total length across frames.
    let totalLength = 0;
    for (const chunk of frameOutputs) {
      // Sum it.
      totalLength += chunk.length;
    }
    // The assembled output.
    const output = new Uint8Array(totalLength);
    // The write cursor.
    let writeCursor = 0;
    for (const chunk of frameOutputs) {
      // Copy the chunk.
      output.set(chunk, writeCursor);
      // Advance.
      writeCursor += chunk.length;
    }
    // Return the assembled output.
    return output;
  }

  // The predefined FSE decoding tables, built once from the default distributions.


  // Convert a Date into the MS-DOS time and date words ZIP headers carry (years before 1980
  // clamp to 1980: the MS-DOS epoch — negative offsets used to wrap into garbage words).
  function DosDateTime(date) {
    // Encode hours, minutes and two-second steps into the time word.
    const timeWord = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    // The clamped year (never below the MS-DOS epoch).
    const year = Math.max(1980, date.getFullYear());
    // Encode the year (offset from 1980), month and day into the date word.
    const dateWord = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    // Return both words.
    return { TimeWord: timeWord, DateWord: dateWord };
  }

  // The CP437 high-byte map for legacy archive names written without the UTF-8 flag (byte 0x90
  // maps to É — it used to carry a SUB control character, corrupting every legacy “É”).
  const Cp437HighBytes = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ".split("");

  // Decode a file-name byte array: UTF-8 names are honored by the caller; legacy names (flag bit 11
  // clear) fall back to the CP437 table so mojibake never replaces real characters.
  function DecodeCp437(nameBytes) {
    // Pure-ASCII names decode identically in both tables.
    let asciiOnly = true;
    // Scan for any high byte.
    for (let i = 0; i < nameBytes.length; i++) {
      // A byte above 7 bits needs the table.
      if (nameBytes[i] > 127) {
        // Remember it.
        asciiOnly = false;
        // Stop scanning.
        break;
      }
    }
    // ASCII resolves straight through the standard decoder.
    if (asciiOnly) {
      // Plain ASCII is valid UTF-8 by definition.
      return new TextDecoder("utf-8").decode(nameBytes);
    }
    // Map every byte through the CP437 table.
    let decoded = "";
    // Walk the bytes.
    for (let i = 0; i < nameBytes.length; i++) {
      // Bytes below 128 map directly; higher ones read the table.
      decoded += (nameBytes[i] < 128) ? String.fromCharCode(nameBytes[i]) : Cp437HighBytes[nameBytes[i] - 128];
    }
    // Return the legacy-decoded name.
    return decoded;
  }

  // Write a little-endian 16-bit word into the buffer at the offset.
  function WriteU16(buffer, offset, value) {
    // Low byte first.
    buffer[offset] = value & 0xff;
    // High byte second.
    buffer[offset + 1] = (value >>> 8) & 0xff;
  }

  // Write a little-endian 32-bit word into the buffer at the offset.
  function WriteU32(buffer, offset, value) {
    // Lowest byte first.
    buffer[offset] = value & 0xff;
    // Second byte.
    buffer[offset + 1] = (value >>> 8) & 0xff;
    // Third byte.
    buffer[offset + 2] = (value >>> 16) & 0xff;
    // Highest byte.
    buffer[offset + 3] = (value >>> 24) & 0xff;
  }

  // Write a little-endian 64-bit value into the buffer at the offset (exact up to 2^53, well past
  // any addressable ZIP64 size; anything beyond would not fit a real file anyway).
  function WriteU64(buffer, offset, value) {
    // The low 32 bits first.
    WriteU32(buffer, offset, value % 4294967296);
    // The high 32 bits second.
    WriteU32(buffer, offset + 4, Math.floor(value / 4294967296));
  }

  // Build a ZIP64 extended-information extra field (id 0x0001) from the 64-bit values it must
  // carry; the fields keep the specification's fixed order (sizes, then offset, then disk start).
  function BuildZip64Extra(values) {
    // The header plus eight bytes per value.
    const extra = new Uint8Array(4 + 8 * values.length);
    // The ZIP64 extra-field id.
    WriteU16(extra, 0, 0x0001);
    // The payload size.
    WriteU16(extra, 2, 8 * values.length);
    // Write every value.
    for (let i = 0; i < values.length; i++) {
      // This value's slot.
      WriteU64(extra, 4 + 8 * i, values[i]);
    }
    // Return the field.
    return extra;
  }

  // Read a little-endian 16-bit word from the buffer at the offset.
  function ReadU16(buffer, offset) {
    // Compose the word from its two bytes.
    return buffer[offset] | (buffer[offset + 1] << 8);
  }

  // Read a little-endian 32-bit word from the buffer at the offset.
  function ReadU32(buffer, offset) {
    // Compose the word from its four bytes.
    return (buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16) | (buffer[offset + 3] << 24)) >>> 0;
  }

  // Create a real ZIP archive from entries: [{ Name, Data }] (Data is a Uint8Array). The classic
  // format is emitted byte-for-byte as before for small archives; the ZIP64 end record, its
  // locator and the per-entry extended-information extra fields appear only when the entry
  // count, a size or an offset outgrows the classic 32-bit and 16-bit fields.
  Zip.CreateZip = async function (entries) {
    // Refuse an empty entry list (an archive with nothing inside is a user error, not a file).
    if (!entries || entries.length === 0) {
      // Fail loudly.
      throw new Error("Cannot create an empty archive.");
    }
    // Zstandard compression stays decode-only in this engine; refuse a request for it honestly.
    for (const entry of entries) {
      // Check for an explicit method request the writer cannot honor.
      if ((entry.Method === 93)) {
        // The honest refusal.
        throw new Error("Zstandard compression (method 93) is decode-only in Floatam; this writer stores or deflates.");
      }
    }
    // Collect the per-entry header bytes and payloads as they are built.
    const localChunks = [];
    // Collect the central-directory records.
    const centralChunks = [];
    // Track the running offset of the next local header.
    let offset = 0;
    // Track whether any entry needed the ZIP64 extra machinery.
    let entryZip64 = false;
    // Stamp every entry with the same creation moment.
    const stamp = DosDateTime(new Date());
    // Process every entry.
    for (const entry of entries) {
      // Read the payload bytes.
      const data = entry.Data;
      // Deflate the payload (pure JavaScript; always available).
      const deflated = DeflateRaw(data);
      // Use deflate when it actually shrinks the entry, stored otherwise.
      const method = (deflated.length < data.length) ? 8 : 0;
      // The stored payload.
      const stored = (method === 8) ? deflated : data;
      // Encode the file name as UTF-8 with the UTF-8 flag set.
      const nameBytes = new TextEncoder().encode(entry.Name);
      // Guard the name-length field (the 16-bit length limit holds even in ZIP64).
      if (nameBytes.length > 0xffff) {
        // Refuse before any header is built.
        throw new Error("File name '" + entry.Name + "' is too long for the ZIP format (over 64 KB encoded).");
      }
      // Compute the CRC over the UNCOMPRESSED payload.
      const crc = Zip.Crc32(data);
      // Whether the entry's own sizes need the 64-bit fields.
      const sizeOverflow = (data.length > MaxClassicSize) || (stored.length > MaxClassicSize);
      // The local ZIP64 extra field carries BOTH sizes when either overflows.
      const localExtra = sizeOverflow ? BuildZip64Extra([data.length, stored.length]) : null;
      // The local header plus the name (plus the extra when present).
      const localHeader = new Uint8Array(30 + nameBytes.length + (localExtra ? localExtra.length : 0));
      // Local file header signature.
      WriteU32(localHeader, 0, 0x04034b50);
      // Version needed to extract (45 for ZIP64 entries, 20 otherwise).
      WriteU16(localHeader, 4, localExtra ? 45 : 20);
      // General purpose flags: bit 11 marks the UTF-8 name.
      WriteU16(localHeader, 6, 0x0800);
      // Compression method.
      WriteU16(localHeader, 8, method);
      // Last modification time.
      WriteU16(localHeader, 10, stamp.TimeWord);
      // Last modification date.
      WriteU16(localHeader, 12, stamp.DateWord);
      // CRC-32 of the uncompressed data.
      WriteU32(localHeader, 14, crc);
      // Compressed size (the sentinel when the local extra field holds the real one).
      WriteU32(localHeader, 18, localExtra ? 0xffffffff : stored.length);
      // Uncompressed size.
      WriteU32(localHeader, 22, localExtra ? 0xffffffff : data.length);
      // File name length.
      WriteU16(localHeader, 26, nameBytes.length);
      // Extra field length.
      WriteU16(localHeader, 28, localExtra ? localExtra.length : 0);
      // The file name bytes.
      localHeader.set(nameBytes, 30);
      // The local ZIP64 extra field.
      if (localExtra) {
        // Append it after the name.
        localHeader.set(localExtra, 30 + nameBytes.length);
      }
      // Queue the local header chunk.
      localChunks.push(localHeader);
      // Queue the payload chunk.
      localChunks.push(stored);
      // The central ZIP64 extra carries a field per overflowing value, in the fixed order
      // (uncompressed size, compressed size, local-header offset).
      const centralValues = [];
      // The uncompressed size.
      if ((data.length > MaxClassicSize)) {
        centralValues.push(data.length);
      }
      // The compressed size.
      if ((stored.length > MaxClassicSize)) {
        centralValues.push(stored.length);
      }
      // The local-header offset.
      if ((offset > MaxClassicSize)) {
        centralValues.push(offset);
      }
      // The central extra field (when any value needed the 64-bit form).
      const centralExtra = centralValues.length > 0 ? BuildZip64Extra(centralValues) : null;
      // Mark the archive's ZIP64 use.
      if (centralExtra) {
        entryZip64 = true;
      }
      // The central-directory record.
      const centralRecord = new Uint8Array(46 + nameBytes.length + (centralExtra ? centralExtra.length : 0));
      // Central directory signature.
      WriteU32(centralRecord, 0, 0x02014b50);
      // Version made by (spec 4.5 for ZIP64 entries, 2.0 otherwise).
      WriteU16(centralRecord, 4, centralExtra ? 45 : 20);
      // Version needed to extract.
      WriteU16(centralRecord, 6, centralExtra ? 45 : 20);
      // General purpose flags (UTF-8).
      WriteU16(centralRecord, 8, 0x0800);
      // Compression method.
      WriteU16(centralRecord, 10, method);
      // Modification time.
      WriteU16(centralRecord, 12, stamp.TimeWord);
      // Modification date.
      WriteU16(centralRecord, 14, stamp.DateWord);
      // CRC-32.
      WriteU32(centralRecord, 16, crc);
      // Compressed size (the sentinel when the extra field holds the real one).
      WriteU32(centralRecord, 20, (stored.length > MaxClassicSize) ? 0xffffffff : stored.length);
      // Uncompressed size.
      WriteU32(centralRecord, 24, (data.length > MaxClassicSize) ? 0xffffffff : data.length);
      // File name length.
      WriteU16(centralRecord, 28, nameBytes.length);
      // Extra field length.
      WriteU16(centralRecord, 30, centralExtra ? centralExtra.length : 0);
      // File comment length.
      WriteU16(centralRecord, 32, 0);
      // Disk number start.
      WriteU16(centralRecord, 34, 0);
      // Internal file attributes.
      WriteU16(centralRecord, 36, 0);
      // External file attributes.
      WriteU32(centralRecord, 38, 0);
      // Offset of the local header (the sentinel when the extra field holds the real one).
      WriteU32(centralRecord, 42, (offset > MaxClassicSize) ? 0xffffffff : offset);
      // The file name bytes.
      centralRecord.set(nameBytes, 46);
      // The central ZIP64 extra field.
      if (centralExtra) {
        // Append it after the name.
        centralRecord.set(centralExtra, 46 + nameBytes.length);
      }
      // Queue the central record.
      centralChunks.push(centralRecord);
      // Advance the local offset past this entry's header and payload.
      offset += localHeader.length + stored.length;
    }
    // Sum the central-directory size.
    const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
    // The ZIP64 end record is required when the entry count, the directory size, the directory
    // offset or any entry's own fields outgrow the classic 16-bit and 32-bit fields.
    const needZip64 = entryZip64 || (entries.length > 0xffff) || (offset > MaxClassicSize) || (centralSize > MaxClassicSize);
    // The end-record chunks (the ZIP64 pair only when needed).
    const eocdChunks = [];
    if (needZip64) {
      // The ZIP64 end-of-central-directory record.
      const zip64Eocd = new Uint8Array(56);
      // ZIP64 EOCD signature.
      WriteU32(zip64Eocd, 0, 0x06064b50);
      // Size of the record's remainder (the extensible data sector is empty).
      WriteU64(zip64Eocd, 4, 44);
      // Version made by (spec 4.5).
      WriteU16(zip64Eocd, 12, 45);
      // Version needed to extract (spec 4.5).
      WriteU16(zip64Eocd, 14, 45);
      // Number of this disk.
      WriteU32(zip64Eocd, 16, 0);
      // Number of the disk with the central directory.
      WriteU32(zip64Eocd, 20, 0);
      // Entries on this disk.
      WriteU64(zip64Eocd, 24, entries.length);
      // Total entries.
      WriteU64(zip64Eocd, 32, entries.length);
      // Central-directory size.
      WriteU64(zip64Eocd, 40, centralSize);
      // Central-directory offset.
      WriteU64(zip64Eocd, 48, offset);
      // The locator, pointing at the record that precedes it.
      const locator = new Uint8Array(20);
      // Locator signature.
      WriteU32(locator, 0, 0x07064b50);
      // Number of the disk with the ZIP64 EOCD.
      WriteU32(locator, 4, 0);
      // The ZIP64 EOCD's offset (it sits right after the central directory).
      WriteU64(locator, 8, offset + centralSize);
      // Total number of disks.
      WriteU32(locator, 16, 1);
      // Queue the ZIP64 pair before the classic EOCD.
      eocdChunks.push(zip64Eocd, locator);
    }
    // The classic end-of-central-directory record (its fields clamp to the classic limits when
    // the ZIP64 record above carries the truth — exactly the convention readers expect).
    const eocd = new Uint8Array(22);
    // EOCD signature.
    WriteU32(eocd, 0, 0x06054b50);
    // Number of this disk.
    WriteU16(eocd, 4, 0);
    // Disk with the central directory.
    WriteU16(eocd, 6, 0);
    // Entries on this disk (clamped to the 0xFFFF sentinel when the count overflows).
    WriteU16(eocd, 8, Math.min(entries.length, 0xffff));
    // Total entries (clamped the same way).
    WriteU16(eocd, 10, Math.min(entries.length, 0xffff));
    // Central-directory size (clamped to the 0xFFFFFFFF sentinel when the directory overflows).
    WriteU32(eocd, 12, Math.min(centralSize, MaxClassicSize));
    // Central-directory offset (clamped the same way).
    WriteU32(eocd, 16, Math.min(offset, MaxClassicSize));
    // Comment length.
    WriteU16(eocd, 20, 0);
    // Queue it last.
    eocdChunks.push(eocd);
    // Concatenate every chunk into the final archive.
    return new Blob([...localChunks, ...centralChunks, ...eocdChunks], { type: "application/zip" });
  };

  // Extract a real ZIP archive; resolves [{ Name, Data, IsDirectory }] with CRC verification per entry.
  // ZIP64 archives are read natively: the locator and the 64-bit end record supply the real counts
  // and offsets, and per-entry extended-information extra fields replace the 0xFFFF/0xFFFFFFFF
  // sentinels in the central records.
  Zip.ExtractZip = async function (archiveBytes) {
    // Locate the EOCD by scanning backwards (the archive may carry a trailing comment up to 64 KB).
    let eocdOffset = -1;
    // The scan starts at the earliest possible comment start.
    const scanFloor = Math.max(0, archiveBytes.length - 22 - 65535);
    // Walk backwards from the end.
    for (let i = archiveBytes.length - 22; i >= scanFloor; i--) {
      // Check for the EOCD signature at this position.
      if (ReadU32(archiveBytes, i) === 0x06054b50) {
        // Remember the hit.
        eocdOffset = i;
        // Stop scanning.
        break;
      }
    }
    // Fail loudly when no EOCD exists.
    if (eocdOffset === -1) {
      // Not a ZIP file.
      throw new Error("This file is not a ZIP archive (no end-of-central-directory record).");
    }
    // Read the classic entry count (a sentinel when a ZIP64 end record holds the real value;
    // exactly 65,535 stays LEGAL in the classic format when no locator backs it).
    let entryCount = ReadU16(archiveBytes, eocdOffset + 10);
    // Read the classic central-directory size.
    let centralSize = ReadU32(archiveBytes, eocdOffset + 12);
    // Read the classic central-directory offset.
    let centralOffset = ReadU32(archiveBytes, eocdOffset + 16);
    // Whether the ZIP64 record carries the real values.
    let zip64 = false;
    // The ZIP64 EOCD's own position (the central directory ends exactly there).
    let zip64EocdOffset = -1;
    // A ZIP64 locator sits immediately before the classic EOCD when the archive is ZIP64.
    if ((eocdOffset >= 20) && (ReadU32(archiveBytes, eocdOffset - 20) === 0x07064b50)) {
      // The locator's 64-bit offset field, read as two little-endian halves.
      zip64EocdOffset = ReadU32(archiveBytes, eocdOffset - 12) + ReadU32(archiveBytes, eocdOffset - 8) * 4294967296;
      // The record's signature must verify where the locator points.
      if ((zip64EocdOffset + 56 > archiveBytes.length) || (ReadU32(archiveBytes, zip64EocdOffset) !== 0x06064b50)) {
        // A locator without its record is corruption, not a format decision.
        throw new Error("Corrupt ZIP: the ZIP64 locator points at a missing end record.");
      }
      // The ZIP64 format is in charge now.
      zip64 = true;
      // The real total entry count (the 64-bit field at offset 32).
      entryCount = ReadU32(archiveBytes, zip64EocdOffset + 32) + ReadU32(archiveBytes, zip64EocdOffset + 36) * 4294967296;
      // The real central-directory size (the 64-bit field at offset 40).
      centralSize = ReadU32(archiveBytes, zip64EocdOffset + 40) + ReadU32(archiveBytes, zip64EocdOffset + 44) * 4294967296;
      // The real central-directory offset (the 64-bit field at offset 48).
      centralOffset = ReadU32(archiveBytes, zip64EocdOffset + 48) + ReadU32(archiveBytes, zip64EocdOffset + 52) * 4294967296;
    }
    // Without a ZIP64 record the offset and size sentinels have nothing backing them.
    if ((!zip64) && ((centralOffset === 0xffffffff) || (centralSize === 0xffffffff))) {
      // An honest corruption message.
      throw new Error("Corrupt ZIP: the central-directory fields hold ZIP64 sentinels without a ZIP64 end record.");
    }
    // Rebasing for archives with a prepended prefix (SFX stubs, mail wrappers): the declared
    // central-directory end must coincide with the record that follows it; any slack is the
    // prefix length. The ZIP64 variant measures against the 64-bit end record (which sits
    // right after the central directory), the classic variant against the EOCD itself.
    const referenceEnd = zip64 ? zip64EocdOffset : eocdOffset;
    // The prefix length.
    const prefixBase = Math.max(0, referenceEnd - centralSize - centralOffset);
    // Start reading records at the rebased central-directory offset.
    let cursor = centralOffset + prefixBase;
    // Collect the extracted entries.
    const extracted = [];
    // Process every central-directory record.
    for (let i = 0; i < entryCount; i++) {
      // Verify the record signature and bounds.
      if ((cursor + 46 > archiveBytes.length) || (ReadU32(archiveBytes, cursor) !== 0x02014b50)) {
        // A corrupt directory aborts the extraction.
        throw new Error("Corrupt ZIP: central directory record " + i + " is damaged.");
      }
      // Read the compression method.
      const method = ReadU16(archiveBytes, cursor + 10);
      // Read the expected CRC.
      const expectedCrc = ReadU32(archiveBytes, cursor + 16);
      // Read the compressed size (a sentinel when the ZIP64 extra field holds the real one).
      let compressedSize = ReadU32(archiveBytes, cursor + 20);
      // Read the uncompressed size (the same sentinel rule).
      let uncompressedSize = ReadU32(archiveBytes, cursor + 24);
      // Read the name length.
      const nameLength = ReadU16(archiveBytes, cursor + 28);
      // Read the extra length.
      const extraLength = ReadU16(archiveBytes, cursor + 30);
      // Read the comment length.
      const commentLength = ReadU16(archiveBytes, cursor + 32);
      // Read the disk start number (a 16-bit field with its own ZIP64 sentinel).
      const diskStart = ReadU16(archiveBytes, cursor + 34);
      // Read the local-header offset (a sentinel when the ZIP64 extra field holds the real one).
      let localOffset = ReadU32(archiveBytes, cursor + 42);
      // Read the general-purpose flags for the name encoding decision.
      const nameFlags = ReadU16(archiveBytes, cursor + 8);
      // The raw name bytes.
      const nameBytes = archiveBytes.subarray(cursor + 46, cursor + 46 + nameLength);
      // Decode the name: UTF-8 when bit 11 is set, the CP437 legacy table otherwise.
      const name = (nameFlags & 0x0800) ? new TextDecoder("utf-8").decode(nameBytes) : DecodeCp437(nameBytes);
      // The extra-field bytes (the ZIP64 record hides among their headers).
      const extraBytes = archiveBytes.subarray(cursor + 46 + nameLength, cursor + 46 + nameLength + extraLength);
      // Walk the extra-field headers.
      let extraCursor = 0;
      while ((extraCursor + 4 <= extraBytes.length)) {
        // This header's id.
        const extraId = ReadU16(extraBytes, extraCursor);
        // This header's data size.
        const extraDataSize = ReadU16(extraBytes, extraCursor + 2);
        // The declared size must stay inside the field.
        if ((extraCursor + 4 + extraDataSize > extraBytes.length)) {
          // Corruption.
          throw new Error("Corrupt ZIP: the extra field of '" + name + "' overruns its declared length.");
        }
        // The ZIP64 extended-information record replaces the sentinel fields, in the fixed
        // order (uncompressed size, compressed size, local-header offset, disk start) and
        // only for the fields that actually hold sentinels.
        if ((extraId === 0x0001)) {
          // The read cursor inside the ZIP64 payload.
          let fieldCursor = extraCursor + 4;
          // The uncompressed size.
          if ((uncompressedSize === 0xffffffff) && (fieldCursor + 8 <= extraCursor + 4 + extraDataSize)) {
            // The 64-bit value as two little-endian halves.
            uncompressedSize = ReadU32(extraBytes, fieldCursor) + ReadU32(extraBytes, fieldCursor + 4) * 4294967296;
            // Advance.
            fieldCursor += 8;
          }
          // The compressed size.
          if ((compressedSize === 0xffffffff) && (fieldCursor + 8 <= extraCursor + 4 + extraDataSize)) {
            // The 64-bit value.
            compressedSize = ReadU32(extraBytes, fieldCursor) + ReadU32(extraBytes, fieldCursor + 4) * 4294967296;
            // Advance.
            fieldCursor += 8;
          }
          // The local-header offset.
          if ((localOffset === 0xffffffff) && (fieldCursor + 8 <= extraCursor + 4 + extraDataSize)) {
            // The 64-bit value.
            localOffset = ReadU32(extraBytes, fieldCursor) + ReadU32(extraBytes, fieldCursor + 4) * 4294967296;
            // Advance.
            fieldCursor += 8;
          }
          // The disk start number (read past, the archive is single-disk anyway).
          if ((diskStart === 0xffff) && (fieldCursor + 4 <= extraCursor + 4 + extraDataSize)) {
            // Advance.
            fieldCursor += 4;
          }
        }
        // Advance to the next extra header.
        extraCursor += 4 + extraDataSize;
      }
      // Encrypted entries (general-purpose flag bit 0) can never be extracted here; fail with
      // the real reason instead of a misleading Huffman error deep inside the inflater.
      if (nameFlags & 0x0001) {
        // The honest refusal.
        throw new Error("'" + name + "' is password-protected (encrypted), which Floatam cannot extract.");
      }
      // Directory entries end with a slash and carry no payload.
      const isDirectory = name.endsWith("/");
      // Advance to the next central record.
      cursor += 46 + nameLength + extraLength + commentLength;
      // Directory entries are emitted empty.
      if (isDirectory) {
        // Emit the directory marker.
        extracted.push({ Name: name, Data: new Uint8Array(0), IsDirectory: true });
        // Continue with the next record.
        continue;
      }
      // Rebase the local header offset through the prefix.
      localOffset += prefixBase;
      // Validate the local header signature at the recorded offset.
      if ((localOffset + 30 > archiveBytes.length) || (ReadU32(archiveBytes, localOffset) !== 0x04034b50)) {
        // Refuse to read from a damaged local header.
        throw new Error("Corrupt ZIP: local header for '" + name + "' is damaged.");
      }
      // Read the local name and extra lengths.
      const localNameLength = ReadU16(archiveBytes, localOffset + 26);
      // The local extra length can differ from the central one (ZIP64 sizes live there).
      const localExtraLength = ReadU16(archiveBytes, localOffset + 28);
      // Compute where the payload starts.
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      // Slice the compressed payload.
      const payload = archiveBytes.subarray(dataStart, dataStart + compressedSize);
      // Hold the inflated payload.
      let data = null;
      // Apply the method.
      if (method === 0) {
        // Stored entries are used as-is.
        data = new Uint8Array(payload);
      } else if (method === 8) {
        // Deflate entries inflate through the pure-JS inflater.
        data = InflateRaw(payload);
      } else if (method === 12) {
        // BZIP2 entries decode through the pure-JS bzip2 decoder.
        data = DecodeBzip2(payload);
      } else if (method === 14) {
        // LZMA entries decode through the pure-JS LZMA decoder (the declared size frames it).
        data = DecodeLzmaZip(payload, uncompressedSize);
      } else if (method === 93) {
        // Zstandard entries decode through the pure-JS frame decoder.
        data = DecodeZstd(payload);
      } else {
        // Unknown methods abort with the method number.
        throw new Error("Unsupported ZIP compression method " + method + " for '" + name + "'.");
      }
      // Verify the declared uncompressed size.
      if (data.length !== uncompressedSize) {
        // Size drift means corruption.
        throw new Error("Corrupt ZIP: '" + name + "' decompressed to " + data.length + " bytes but the directory declares " + uncompressedSize + ".");
      }
      // Verify the CRC-32 checksum.
      if (Zip.Crc32(data) !== expectedCrc) {
        // CRC mismatch means corruption.
        throw new Error("Corrupt ZIP: CRC-32 mismatch for '" + name + "'.");
      }
      // Emit the verified entry.
      extracted.push({ Name: name, Data: data, IsDirectory: false });
    }
    // Return every extracted entry.
    return extracted;
  };

  // Export the raw deflate/inflate primitives for the archive engine (GZIP framing builds on
  // them); they stay byte-exact with what the ZIP paths themselves use.
  Zip.DeflateRaw = DeflateRaw;
  // The inflater export.
  Zip.InflateRaw = InflateRaw;
  // A shared SHA-256 hex helper for the hashing tools (one implementation everywhere).
  Zip.Sha256Hex = async function (bytes) {
    // Digest through WebCrypto.
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    // The hex string.
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  };
  // Attach the module to the global namespace.
  window.Floatam.Zip = Zip;
})();
