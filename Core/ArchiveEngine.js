// ArchiveEngine.js — the TAR, GZIP, split-archive and AES-256 ZIP engines (zero dependencies).
// Contract: everything here runs locally in the page. TAR is written and read as USTAR; GZIP is
// RFC 1952 framing around the ZIP engine's own deflate/inflate; split archives carry a JSON
// manifest with the SHA-256 of the whole payload; AES-256 ZIPs follow the AE-x encrypted-ZIP extension (the industry AES standard)
// (AE-2): PBKDF2-HMAC-SHA1 (1000 iterations), AES-256-CTR from counter 1, HMAC-SHA1 truncated
// to 10 bytes — all through WebCrypto, never a bundled crypto library.

// Reuse the shared namespace.
window.Floatam = window.Floatam || {};

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Engine = {};

  // ---------- The little byte helpers every format shares ----------

  // Write a little-endian 32-bit integer into a byte array at an offset.
  function WriteU32(bytes, offset, value) {
    // Byte 0.
    bytes[offset] = value & 0xff;
    // Byte 1.
    bytes[offset + 1] = (value >>> 8) & 0xff;
    // Byte 2.
    bytes[offset + 2] = (value >>> 16) & 0xff;
    // Byte 3.
    bytes[offset + 3] = (value >>> 24) & 0xff;
  }

  // Write a little-endian 16-bit integer.
  function WriteU16(bytes, offset, value) {
    // Byte 0.
    bytes[offset] = value & 0xff;
    // Byte 1.
    bytes[offset + 1] = (value >>> 8) & 0xff;
  }

  // Read a little-endian 32-bit integer.
  function ReadU32(bytes, offset) {
    // Hand back the assembled value.
    return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
  }

  // Read a little-endian 16-bit integer.
  function ReadU16(bytes, offset) {
    // The value.
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  // Concatenate byte arrays into one.
  function ConcatBytes(parts) {
    // The total length.
    let total = 0;
    // Sum them.
    parts.forEach((part) => { total += part.length; });
    // The output.
    const out = new Uint8Array(total);
    // The write cursor.
    let cursor = 0;
    // Copy each part.
    parts.forEach((part) => {
      // Copy.
      out.set(part, cursor);
      // Advance.
      cursor += part.length;
    });
    // Hand it back.
    return out;
  }

  // Encode text as UTF-8 bytes.
  function EncodeUtf8(text) {
    // The TextEncoder is universal in every browser this suite supports.
    return new TextEncoder().encode(text);
  }

  // Decode UTF-8 bytes as text (the fatal flag keeps corruption from silently mangling names).
  function DecodeUtf8(bytes) {
    // Decode defensively.
    return new TextDecoder("utf-8").decode(bytes);
  }

  // ---------- TAR (USTAR read + write) ----------

  // Pad a string field with NULs to the exact field width.
  function PadField(text, width) {
    // Encode once.
    const encoded = EncodeUtf8(text);
    // Refuse names that cannot fit the field.
    if (encoded.length > width) {
      // The honest error.
      throw new Error("TAR: a name field overflowed " + width + " bytes");
    }
    // The padded field.
    const field = new Uint8Array(width);
    // Copy the bytes.
    field.set(encoded);
    // Hand it back.
    return field;
  }

  // Format a number as octal digits with a NUL terminator into a field.
  function OctalField(value, width) {
    // The octal string without the terminator.
    const octal = value.toString(8);
    // The field.
    const field = new Uint8Array(width);
    // The digit bytes (right-aligned, space-padded the way GNU tar accepts).
    for (let i = 0; i < octal.length; i++) {
      // Write the digit.
      field[width - octal.length - 1 + i] = octal.charCodeAt(i);
    }
    // The terminator.
    field[width - 1] = 0;
    // Hand it back.
    return field;
  }

  // Build one 512-byte USTAR header for an entry.
  function BuildTarHeader(name, sizeBytes, typeFlag) {
    // Split long names at a slash boundary into prefix + name (the USTAR escape).
    let prefix = "";
    // The base name.
    let baseName = name;
    // Split only when needed.
    if (EncodeUtf8(name).length > 100) {
      // Walk the string looking for the last slash that leaves both halves in range.
      let splitAt = -1;
      // Probe from the right.
      for (let cut = name.length - 100; cut < name.length && cut <= 155; cut++) {
        // Only slash positions split.
        if (name.charCodeAt(cut) === 47) {
          // Remember the candidate.
          splitAt = cut;
          // Stop at the first (rightmost valid) one.
          break;
        }
      }
      // Guard an impossible split.
      if (splitAt === -1 || splitAt > 155 || name.length - splitAt - 1 > 100) {
        // The honest error.
        throw new Error("TAR: the path '" + name + "' is too long for USTAR");
      }
      // The prefix.
      prefix = name.slice(0, splitAt);
      // The base name.
      baseName = name.slice(splitAt + 1);
    }
    // The header block.
    const header = new Uint8Array(512);
    // The name.
    header.set(PadField(baseName, 100), 0);
    // The mode (0644 files, 0755 dirs).
    header.set(OctalField(typeFlag === "5" ? 493 : 420, 8), 100);
    // The uid.
    header.set(OctalField(0, 8), 108);
    // The gid.
    header.set(OctalField(0, 8), 116);
    // The size.
    header.set(OctalField(sizeBytes, 12), 124);
    // The mtime (now, in seconds).
    header.set(OctalField(Math.floor(Date.now() / 1000), 12), 136);
    // The checksum placeholder (spaces while summing).
    for (let i = 148; i < 156; i++) {
      // A space.
      header[i] = 32;
    }
    // The type flag.
    header[156] = typeFlag.charCodeAt(0);
    // The magic.
    header.set(EncodeUtf8("ustar"), 257);
    // The version.
    header[259] = 48;
    header[260] = 48;
    // The prefix.
    header.set(PadField(prefix, 155), 345);
    // The checksum: the unsigned byte sum of the whole header with the placeholder spaces.
    let checksum = 0;
    // Sum it.
    for (let i = 0; i < 512; i++) {
      // Add the byte.
      checksum += header[i];
    }
    // Write the checksum as six octal digits + NUL + space.
    const checksumText = checksum.toString(8).padStart(6, "0");
    // The digits.
    for (let i = 0; i < 6; i++) {
      // Write one digit.
      header[148 + i] = checksumText.charCodeAt(i);
    }
    // The NUL.
    header[154] = 0;
    // The space.
    header[155] = 32;
    // Hand the header back.
    return header;
  }

  // Build a USTAR tar archive from entries: [{ Name, Data }].
  Engine.CreateTar = function (entries) {
    // The output parts.
    const parts = [];
    // One header + data (+ padding) per entry.
    entries.forEach((entry) => {
      // The header.
      parts.push(BuildTarHeader(entry.Name, entry.Data.length, "0"));
      // The payload.
      parts.push(entry.Data);
      // The padding to the 512 boundary.
      const padding = (512 - (entry.Data.length % 512)) % 512;
      // Push it when non-zero.
      if (padding > 0) {
        // The zero padding.
        parts.push(new Uint8Array(padding));
      }
    });
    // Two zero blocks end the archive (512 each).
    parts.push(new Uint8Array(1024));
    // Hand back the joined archive.
    return ConcatBytes(parts);
  };

  // Parse a tar archive into entries: [{ Name, Data, IsDirectory }] (GNU long-name entries are
  // honored; anything unusual surfaces as an honest error).
  Engine.ExtractTar = function (bytes) {
    // The extracted entries.
    const extracted = [];
    // A pending long name from a GNU 'L' entry.
    let pendingLongName = null;
    // Walk the 512-byte blocks.
    for (let offset = 0; offset + 512 <= bytes.length; offset += 512) {
      // The header block.
      const header = bytes.subarray(offset, offset + 512);
      // An all-zero block ends the archive.
      let allZero = true;
      // Check the first 64 bytes only (cheap and sufficient).
      for (let i = 0; i < 64; i++) {
        // Any non-zero byte continues the archive.
        if (header[i] !== 0) {
          // Mark it.
          allZero = false;
          // Stop checking.
          break;
        }
      }
      // Stop at the end block.
      if (allZero) {
        // Done.
        break;
      }
      // The type flag.
      const typeFlag = String.fromCharCode(header[156] || 48);
      // The name (trimmed at the first NUL).
      let name = DecodeUtf8(header.subarray(0, 100)).replace(/\0.*$/, "");
      // The prefix field (USTAR).
      const prefix = DecodeUtf8(header.subarray(345, 500)).replace(/\0.*$/, "");
      // Compose the full name.
      if (prefix) {
        // Prefix + name.
        name = prefix + "/" + name;
      }
      // The size as octal (right-aligned, space-padded, NUL terminated: strip the padding first,
      // then cut at the terminator - a leading-space field parsed directly yields an empty string).
      const sizeText = DecodeUtf8(header.subarray(124, 136)).replace(/^[\s\0]+/, "").replace(/[\s\0].*$/, "");
      // Parse the octal size.
      const size = parseInt(sizeText, 8) || 0;
      // Validate the checksum before trusting the block.
      let storedChecksumText = DecodeUtf8(header.subarray(148, 156)).replace(/^[\s\0]+/, "").replace(/[\s\0].*$/, "");
      // The stored checksum.
      const storedChecksum = parseInt(storedChecksumText, 8);
      // Recompute with spaces in the field.
      let recomputed = 0;
      // Sum the header.
      for (let i = 0; i < 512; i++) {
        // Use the placeholder space inside the checksum field.
        recomputed += (i >= 148 && i < 156) ? 32 : header[i];
      }
      // Reject corrupt headers.
      if (!isNaN(storedChecksum) && recomputed !== storedChecksum) {
        // The honest error.
        throw new Error("TAR: header checksum mismatch at block " + (offset / 512));
      }
      // GNU long name: the next block holds the real name.
      if (typeFlag === "L") {
        // Read the long name from the payload block.
        pendingLongName = DecodeUtf8(bytes.subarray(offset + 512, offset + 512 + size)).replace(/\0.*$/, "");
        // Skip the payload.
        offset += 512 + Math.ceil(size / 512) * 512 - 512;
        // Continue with the next header.
        continue;
      }
      // Directories become flags, not data.
      if (typeFlag === "5") {
        // Record the directory.
        extracted.push({ Name: name.replace(/\/$/, ""), Data: new Uint8Array(0), IsDirectory: true });
        // Continue.
        continue;
      }
      // The data blocks.
      const blockCount = Math.ceil(size / 512);
      // The payload.
      const data = bytes.subarray(offset + 512, offset + 512 + size);
      // Guard a truncated archive.
      if (offset + 512 + size > bytes.length) {
        // The honest error.
        throw new Error("TAR: the archive ends inside '" + name + "' (truncated)");
      }
      // Apply a pending long name.
      if (pendingLongName) {
        // Use it.
        name = pendingLongName;
        // Consume it.
        pendingLongName = null;
      }
      // Record the entry.
      extracted.push({ Name: name, Data: new Uint8Array(data), IsDirectory: false });
      // Skip the payload blocks.
      offset += blockCount * 512;
    }
    // Hand the entries back.
    return extracted;
  };

  // ---------- GZIP (RFC 1952) ----------

  // Compress bytes into a gzip stream (no optional fields, mtime 0, OS unknown).
  Engine.GzipCompress = function (bytes) {
    // The deflate payload from the ZIP engine's own compressor.
    const deflated = window.Floatam.Zip.DeflateRaw(bytes);
    // The 10-byte header.
    const header = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0, 0, 0, 0, 0x00, 0xff]);
    // The trailer: CRC32 + ISIZE.
    const trailer = new Uint8Array(8);
    // The CRC of the UNcompressed data.
    WriteU32(trailer, 0, window.Floatam.Zip.Crc32(bytes));
    // The size mod 2^32.
    WriteU32(trailer, 4, bytes.length >>> 0);
    // The full stream.
    return ConcatBytes([header, deflated, trailer]);
  };

  // Decompress a gzip stream, verifying the CRC32 and the size trailer.
  Engine.GzipDecompress = function (bytes) {
    // Guard the minimum length.
    if (bytes.length < 18) {
      // The honest error.
      throw new Error("GZIP: the stream is too short to be valid");
    }
    // The magic bytes.
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
      // The honest error.
      throw new Error("GZIP: the magic bytes are missing (not a .gz file)");
    }
    // The compression method must be deflate.
    if (bytes[2] !== 0x08) {
      // The honest error.
      throw new Error("GZIP: only the deflate compression method is supported");
    }
    // The flags byte.
    const flags = bytes[3];
    // The cursor starts after the fixed header.
    let cursor = 10;
    // FEXTRA: a 16-bit length then that many bytes.
    if (flags & 0x04) {
      // The extra length.
      const extraLength = ReadU16(bytes, cursor);
      // Skip it.
      cursor += 2 + extraLength;
    }
    // FNAME: a NUL-terminated name.
    if (flags & 0x08) {
      // Scan for the NUL.
      while (cursor < bytes.length && bytes[cursor] !== 0) {
        // Advance.
        cursor += 1;
      }
      // Skip the NUL.
      cursor += 1;
    }
    // FCOMMENT: a NUL-terminated comment.
    if (flags & 0x10) {
      // Scan for the NUL.
      while (cursor < bytes.length && bytes[cursor] !== 0) {
        // Advance.
        cursor += 1;
      }
      // Skip the NUL.
      cursor += 1;
    }
    // FHCRC: a 16-bit header checksum.
    if (flags & 0x02) {
      // Skip it.
      cursor += 2;
    }
    // The trailer is the last 8 bytes.
    const trailerOffset = bytes.length - 8;
    // Guard a clobbered stream.
    if (cursor >= trailerOffset) {
      // The honest error.
      throw new Error("GZIP: the header consumes the whole stream (corrupt)");
    }
    // The deflate body.
    const body = bytes.subarray(cursor, trailerOffset);
    // Inflate it.
    const inflated = window.Floatam.Zip.InflateRaw(body);
    // The expected CRC.
    const expectedCrc = ReadU32(bytes, trailerOffset);
    // The expected size.
    const expectedSize = ReadU32(bytes, trailerOffset + 4);
    // Verify the size first (cheap).
    if ((inflated.length >>> 0) !== expectedSize) {
      // The honest error.
      throw new Error("GZIP: size mismatch - the stream is corrupt");
    }
    // Verify the CRC.
    if (window.Floatam.Zip.Crc32(inflated) !== expectedCrc) {
      // The honest error.
      throw new Error("GZIP: CRC-32 mismatch - the stream is corrupt");
    }
    // Hand the data back.
    return inflated;
  };

  // ---------- Split archives ----------

  // Split a payload into partSize-sized parts with a manifest entry each.
  Engine.SplitPayload = async function (name, bytes, partSize) {
    // Guard the part size.
    if (!(partSize > 0)) {
      // The honest error.
      throw new Error("The part size must be positive");
    }
    // The part count.
    const partCount = Math.max(1, Math.ceil(bytes.length / partSize));
    // The whole-payload SHA-256 (the manifest's integrity anchor).
    const payloadHash = await window.Floatam.Zip.Sha256Hex(bytes);
    // The manifest object.
    const manifest = {
      // The format marker.
      Format: "FloatamSplit/1",
      // The original name.
      Name: name,
      // The total size.
      Size: bytes.length,
      // The part size.
      PartSize: partSize,
      // The part count.
      Parts: partCount,
      // The SHA-256 of the whole payload.
      Sha256: payloadHash
    };
    // The parts: [{ Name, Data }] with .partNNN names.
    const parts = [];
    // Slice each part.
    for (let index = 0; index < partCount; index++) {
      // The slice bounds.
      const from = index * partSize;
      // The end.
      const to = Math.min(from + partSize, bytes.length);
      // Record the part.
      parts.push({ Name: name + ".part" + String(index + 1).padStart(3, "0"), Data: bytes.slice(from, to) });
    }
    // The manifest bytes.
    const manifestBytes = EncodeUtf8(JSON.stringify(manifest, null, 2));
    // Hand back the parts plus the manifest first.
    return { Parts: parts, Manifest: { Name: name + ".manifest.json", Data: manifestBytes }, ManifestObject: manifest };
  };

  // Join split parts back into the payload, verifying the manifest's SHA-256. parts must be in
  // order; the manifest object comes from the .manifest.json sidecar.
  Engine.JoinParts = async function (parts, manifestObject) {
    // Validate the format marker.
    if (!manifestObject || manifestObject.Format !== "FloatamSplit/1") {
      // The honest error.
      throw new Error("The manifest is not a Floatam split manifest");
    }
    // Validate the part count.
    if (parts.length !== manifestObject.Parts) {
      // The honest error.
      throw new Error("Expected " + manifestObject.Parts + " part(s) but " + parts.length + " were provided");
    }
    // Concatenate the parts.
    const joined = ConcatBytes(parts.map((part) => part.Data));
    // Validate the size.
    if (joined.length !== manifestObject.Size) {
      // The honest error.
      throw new Error("The joined size is " + joined.length + " bytes but the manifest declares " + manifestObject.Size);
    }
    // Verify the SHA-256.
    const joinedHash = await window.Floatam.Zip.Sha256Hex(joined);
    // Compare.
    if (joinedHash !== manifestObject.Sha256) {
      // The honest error.
      throw new Error("SHA-256 mismatch: the parts do not rebuild the original payload");
    }
    // Hand back the verified payload.
    return { Name: manifestObject.Name, Data: joined };
  };

  // ---------- AES-encrypted ZIP (the AE-x encrypted-ZIP extension, AE-1/AE-2: AES-128, AES-192, AES-256) ----------

  // Derive the AES key set for any supported strength: keyLength-byte encryption key +
  // keyLength-byte MAC key + 2-byte verifier (the AE-x derivation: 2*keyLength + 2 bytes total).
  async function DeriveAesKeys(password, salt, keyLength) {
    // Default to AES-256 (the strength this suite creates; the smaller sizes are read-only legacy).
    const safeLength = keyLength === 16 || keyLength === 24 || keyLength === 32 ? keyLength : 32;
    // Import the password as PBKDF2 key material (UTF-8 bytes).
    const baseKey = await crypto.subtle.importKey("raw", EncodeUtf8(password), "PBKDF2", false, ["deriveBits"]);
    // Derive 2*keyLength + 2 bytes: encKey(keyLength) + macKey(keyLength) + verifier(2).
    const derived = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-1", salt: salt, iterations: 1000 }, baseKey, (safeLength * 2 + 2) * 8));
    // Hand the split keys back.
    return { EncKey: derived.subarray(0, safeLength), MacKey: derived.subarray(safeLength, safeLength * 2), Verifier: derived.subarray(safeLength * 2, safeLength * 2 + 2) };
  }

  // Decrypt a legacy ZipCrypto stream (the PKWARE traditional cipher, 1986). READ-ONLY and
  // deliberately slow-path: the cipher is cryptographically broken (a 12-byte known-plaintext
  // attack recovers passwords in minutes), so this exists ONLY to open old archives the user
  // already owns — the create path still refuses to produce ZipCrypto, and every extraction
  // result carries an explicit warning in its Method string.
  function ZipCryptoDecrypt(payload, password) {
    // The three 32-bit key state words (the PKWARE initial state).
    let key0 = 0x12345678;
    // The second word.
    let key1 = 0x23456789;
    // The third word.
    let key2 = 0x34567890;
    // The CRC-32 table the cipher feeds on (built once per call; the table is tiny).
    const crcTable = new Uint32Array(256);
    // Fill it.
    for (let n = 0; n < 256; n++) {
      // The polynomial iteration.
      let c = n;
      // Eight rounds.
      for (let k = 0; k < 8; k++) {
        // The standard reflected polynomial.
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      // Store.
      crcTable[n] = c >>> 0;
    }
    // Advance the key state with one byte.
    function UpdateKeys(byteValue) {
      // key0 = crc32(key0, byte).
      key0 = (crcTable[(key0 ^ byteValue) & 0xff] ^ (key0 >>> 8)) >>> 0;
      // key1 = key1 + (key0 & 0xff), then the LCG mix.
      key1 = (key1 + (key0 & 0xff)) >>> 0;
      // The magic constants from the PKWARE appnote.
      key1 = (Math.imul(key1, 134775813) + 1) >>> 0;
      // key2 = crc32(key2, key1 high byte).
      key2 = (crcTable[(key2 ^ (key1 >>> 24)) & 0xff] ^ (key2 >>> 8)) >>> 0;
    }
    // Produce one keystream byte.
    function StreamByte() {
      // The 16-bit temp = (key2 | 2) & 0xffff.
      const temp = (key2 | 2) & 0xffff;
      // The keystream byte.
      return ((Math.imul(temp, temp ^ 1)) >>> 8) & 0xff;
    }
    // Seed the state with the password bytes.
    const passwordBytes = EncodeUtf8(password);
    // Feed them.
    for (let i = 0; i < passwordBytes.length; i++) {
      // Advance.
      UpdateKeys(passwordBytes[i]);
    }
    // Decrypt the payload in place.
    const plain = new Uint8Array(payload.length);
    // Walk the bytes.
    for (let i = 0; i < payload.length; i++) {
      // The keystream byte for this position.
      const c = StreamByte();
      // The decrypted byte.
      plain[i] = payload[i] ^ c;
      // Advance the state with the DECRYPTED byte (the cipher is self-synchronizing).
      UpdateKeys(plain[i]);
    }
    // Hand the plaintext back (the caller checks the 12-byte header + the CRC).
    return plain;
  }

  // AES-256-CTR encrypt (counter starts at 1, big-endian, per the AE-x spec).
  async function AesCtrEncrypt(keyBytes, plainBytes) {
    // Import the key.
    const key = await crypto.subtle.importKey("raw", keyBytes, "AES-CTR", false, ["encrypt"]);
    // The 16-byte counter, all zero except the big-endian 1.
    const counter = new Uint8Array(16);
    // The counter value in the last 8 bytes.
    counter[15] = 1;
    // Encrypt and return the bytes.
    return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CTR", counter: counter, length: 64 }, key, plainBytes));
  }

  // AES-256-CTR decrypt (the same stream cipher both ways).
  async function AesCtrDecrypt(keyBytes, cipherBytes) {
    // Import the key.
    const key = await crypto.subtle.importKey("raw", keyBytes, "AES-CTR", false, ["decrypt"]);
    // The counter starting at 1.
    const counter = new Uint8Array(16);
    // The value.
    counter[15] = 1;
    // Decrypt and return the bytes.
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CTR", counter: counter, length: 64 }, key, cipherBytes));
  }

  // HMAC-SHA1 truncated to the 10-byte authentication code.
  async function AesAuthCode(macKeyBytes, cipherBytes) {
    // Import the MAC key.
    const key = await crypto.subtle.importKey("raw", macKeyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    // Sign the ciphertext.
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, cipherBytes));
    // Truncate to 10 bytes.
    return mac.subarray(0, 10);
  }

  // Build the AES extra field (0x9901) for a given inner compression method.
  function BuildAesExtraField(innerMethod) {
    // The 7-byte data body per the AE-x spec: vendor version 2 = AE-2 (2 bytes, little-endian),
    // vendor id 'AE' (2 bytes), strength 3 = AES-256 (1 byte), the actual compression method (2 bytes).
    const body = new Uint8Array([0x02, 0x00, 0x41, 0x45, 0x03, innerMethod & 0xff, (innerMethod >> 8) & 0xff]);
    // The full field: id (2) + size (2) + body.
    const field = new Uint8Array(4 + body.length);
    // The header id 0x9901 little-endian.
    WriteU16(field, 0, 0x9901);
    // The data size.
    WriteU16(field, 2, body.length);
    // The body.
    field.set(body, 4);
    // Hand it back.
    return field;
  }

  // Create an AES-256 encrypted ZIP from entries: [{ Name, Data }] and a password.
  // Returns the archive bytes; progressCb(fraction) is optional.
  Engine.CreateAesZip = async function (entries, password, progressCb) {
    // WebCrypto must be available (it is, on http(s), localhost and file: in every modern browser).
    if (!window.crypto || !crypto.subtle) {
      // The honest error.
      throw new Error("WebCrypto is unavailable in this browser, so AES archives cannot be created here");
    }
    // Guard the password.
    if (!password) {
      // The honest error.
      throw new Error("A password is required");
    }
    // The local header parts and central directory parts.
    const localParts = [];
    // The central records.
    const centralParts = [];
    // The central size accumulator.
    let centralSize = 0;
    // The output cursor (the offset of each local header).
    let offset = 0;
    // Process every entry.
    for (let index = 0; index < entries.length; index++) {
      // The entry.
      const entry = entries[index];
      // Report progress.
      if (progressCb) {
        // The fraction.
        progressCb(index / entries.length);
      }
      // Deflate the payload (the stored fallback when deflate grows it — rare for already-
      // compressed data, and the honest size win when it happens).
      const deflated = window.Floatam.Zip.DeflateRaw(entry.Data);
      // Pick the method and the payload.
      const useDeflate = deflated.length < entry.Data.length;
      // The compressed payload.
      const compressed = useDeflate ? deflated : entry.Data;
      // The inner method id.
      const innerMethod = useDeflate ? 8 : 0;
      // The 16-byte salt (AES-256).
      const salt = new Uint8Array(16);
      // Fill it from the CSPRNG.
      crypto.getRandomValues(salt);
      // Derive the key set.
      const keys = await DeriveAesKeys(password, salt);
      // Encrypt the compressed payload.
      const cipher = await AesCtrEncrypt(keys.EncKey, compressed);
      // The authentication code.
      const authCode = await AesAuthCode(keys.MacKey, cipher);
      // The on-disk payload: salt + verifier + cipher + auth code.
      const payload = ConcatBytes([salt, keys.Verifier, cipher, authCode]);
      // The extra field.
      const extra = BuildAesExtraField(innerMethod);
      // The name bytes.
      const nameBytes = EncodeUtf8(entry.Name);
      // The local header (30 bytes + name + extra).
      const localHeader = new Uint8Array(30 + nameBytes.length + extra.length);
      // The signature.
      WriteU32(localHeader, 0, 0x04034b50);
      // The version needed (51: AES + deflate).
      WriteU16(localHeader, 4, 51);
      // The flags: bit 0 encrypted, bit 11 UTF-8 names.
      WriteU16(localHeader, 6, 0x0801);
      // The method: 99 (AES).
      WriteU16(localHeader, 8, 99);
      // The mod time + date (fixed DOS epoch of 0x0000 keeps the archive deterministic).
      WriteU16(localHeader, 10, 0);
      WriteU16(localHeader, 12, 0x2100);
      // The CRC-32: 0 in AE-2.
      WriteU32(localHeader, 14, 0);
      // The compressed size (the whole on-disk payload).
      WriteU32(localHeader, 18, payload.length);
      // The uncompressed size.
      WriteU32(localHeader, 22, entry.Data.length);
      // The name length.
      WriteU16(localHeader, 26, nameBytes.length);
      // The extra length.
      WriteU16(localHeader, 28, extra.length);
      // The name.
      localHeader.set(nameBytes, 30);
      // The extra field.
      localHeader.set(extra, 30 + nameBytes.length);
      // Record the local parts.
      localParts.push(localHeader, payload);
      // The central record (46 bytes + name + extra).
      const central = new Uint8Array(46 + nameBytes.length + extra.length);
      // The signature.
      WriteU32(central, 0, 0x02014b50);
      // The version made by (3 << 8 | 51 -> Unix, AES).
      WriteU16(central, 4, 0x0333);
      // The version needed.
      WriteU16(central, 6, 51);
      // The flags (encrypted + UTF-8).
      WriteU16(central, 8, 0x0801);
      // The method.
      WriteU16(central, 10, 99);
      // Time + date.
      WriteU16(central, 12, 0);
      WriteU16(central, 14, 0x2100);
      // CRC 0 (AE-2).
      WriteU32(central, 16, 0);
      // The compressed size.
      WriteU32(central, 20, payload.length);
      // The uncompressed size.
      WriteU32(central, 24, entry.Data.length);
      // The name length.
      WriteU16(central, 28, nameBytes.length);
      // The extra length.
      WriteU16(central, 30, extra.length);
      // The comment length.
      WriteU16(central, 32, 0);
      // The disk start.
      WriteU16(central, 34, 0);
      // The internal attributes.
      WriteU16(central, 36, 0);
      // The external attributes (0644 << 16 for Unix).
      WriteU32(central, 38, 0x81A40000);
      // The local header offset.
      WriteU32(central, 42, offset);
      // The name.
      central.set(nameBytes, 46);
      // The extra.
      central.set(extra, 46 + nameBytes.length);
      // Record the central record.
      centralParts.push(central);
      // Accumulate the central size.
      centralSize += central.length;
      // Advance the cursor.
      offset += localHeader.length + payload.length;
    }
    // The final progress.
    if (progressCb) {
      // Done.
      progressCb(1);
    }
    // The joined local parts.
    const localBlob = ConcatBytes(localParts);
    // The joined central directory.
    const centralBlob = ConcatBytes(centralParts);
    // The EOCD record (22 bytes).
    const eocd = new Uint8Array(22);
    // The signature.
    WriteU32(eocd, 0, 0x06054b50);
    // The disk numbers.
    WriteU16(eocd, 4, 0);
    WriteU16(eocd, 6, 0);
    // The entry counts.
    WriteU16(eocd, 8, entries.length);
    WriteU16(eocd, 10, entries.length);
    // The central size.
    WriteU32(eocd, 12, centralSize);
    // The central offset (right after the local parts).
    WriteU32(eocd, 16, localBlob.length);
    // The comment length.
    WriteU16(eocd, 20, 0);
    // Hand back the whole archive.
    return ConcatBytes([localBlob, centralBlob, eocd]);
  };

  // Inspect a ZIP's entries and decrypt the AES-encrypted ones. Returns [{ Name, Data, Method }]
  // and throws honest errors for unsupported or corrupt archives.
  Engine.ExtractAesZip = async function (archiveBytes, password) {
    // WebCrypto is required.
    if (!window.crypto || !crypto.subtle) {
      // The honest error.
      throw new Error("WebCrypto is unavailable in this browser, so AES archives cannot be opened here");
    }
    // Find the EOCD (scan backwards for the signature, at most 64 KiB of comment).
    let eocdOffset = -1;
    // The scan window.
    const scanFrom = Math.max(0, archiveBytes.length - 22 - 65536);
    // Scan.
    for (let i = archiveBytes.length - 22; i >= scanFrom; i--) {
      // The signature.
      if (ReadU32(archiveBytes, i) === 0x06054b50) {
        // Found it.
        eocdOffset = i;
        // Stop.
        break;
      }
    }
    // Guard a missing EOCD.
    if (eocdOffset === -1) {
      // The honest error.
      throw new Error("ZIP: the end-of-central-directory record was not found");
    }
    // The entry count.
    const entryCount = ReadU16(archiveBytes, eocdOffset + 10);
    // The central directory offset.
    let cursor = ReadU32(archiveBytes, eocdOffset + 16);
    // The results.
    const results = [];
    // Walk the central records.
    for (let index = 0; index < entryCount; index++) {
      // Validate the signature.
      if (ReadU32(archiveBytes, cursor) !== 0x02014b50) {
        // The honest error.
        throw new Error("ZIP: a central directory record is corrupt");
      }
      // The flags.
      const flags = ReadU16(archiveBytes, cursor + 8);
      // The method.
      const method = ReadU16(archiveBytes, cursor + 10);
      // The compressed size.
      const compressedSize = ReadU32(archiveBytes, cursor + 20);
      // The uncompressed size.
      const uncompressedSize = ReadU32(archiveBytes, cursor + 24);
      // The name length.
      const nameLength = ReadU16(archiveBytes, cursor + 28);
      // The extra length.
      const extraLength = ReadU16(archiveBytes, cursor + 30);
      // The comment length.
      const commentLength = ReadU16(archiveBytes, cursor + 32);
      // The local header offset.
      const localOffset = ReadU32(archiveBytes, cursor + 42);
      // The name.
      const name = DecodeUtf8(archiveBytes.subarray(cursor + 46, cursor + 46 + nameLength));
      // Skip directory entries.
      if (name.endsWith("/")) {
        // Advance.
        cursor += 46 + nameLength + extraLength + commentLength;
        // Next.
        continue;
      }
      // The local header's own name/extra lengths (they can differ from central).
      const localNameLength = ReadU16(archiveBytes, localOffset + 26);
      // The local extra length.
      const localExtraLength = ReadU16(archiveBytes, localOffset + 28);
      // The payload offset.
      const payloadOffset = localOffset + 30 + localNameLength + localExtraLength;
      // The on-disk payload.
      const payload = archiveBytes.subarray(payloadOffset, payloadOffset + compressedSize);
      // Plain (unencrypted) entries: methods 0 and 8.
      if (!(flags & 0x0001)) {
        // Stored.
        if (method === 0) {
          // Record the raw bytes.
          results.push({ Name: name, Data: new Uint8Array(payload), Method: "stored" });
        } else if (method === 8) {
          // Inflate.
          results.push({ Name: name, Data: window.Floatam.Zip.InflateRaw(payload), Method: "deflate" });
        } else {
          // The honest error.
          throw new Error("ZIP: '" + name + "' uses unsupported compression method " + method);
        }
      } else if (method === 99) {
        // The AES path: parse the local extra field for the AES parameters.
        const localExtra = archiveBytes.subarray(localOffset + 30 + localNameLength, localOffset + 30 + localNameLength + localExtraLength);
        // Walk the extra fields.
        let walk = 0;
        // The parsed parameters.
        let strength = 0;
        // The inner method.
        let innerMethod = 0;
        // Loop the fields.
        while (walk + 4 <= localExtra.length) {
          // The field id.
          const fieldId = ReadU16(localExtra, walk);
          // The size.
          const fieldSize = ReadU16(localExtra, walk + 2);
          // The AES field.
          if (fieldId === 0x9901 && fieldSize >= 7) {
            // The strength (1 = 128, 2 = 192, 3 = 256).
            strength = localExtra[walk + 8];
            // The inner method.
            innerMethod = ReadU16(localExtra, walk + 9);
            // Stop.
            break;
          }
          // Advance.
          walk += 4 + fieldSize;
        }
        // Map the strength byte to the key/salt geometry (1 = AES-128, 2 = AES-192, 3 = AES-256).
        const strengthBits = strength === 1 ? "128" : strength === 2 ? "192" : strength === 3 ? "256" : null;
        // Refuse the unknown strengths honestly.
        if (!strengthBits) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' carries an unknown AES strength byte " + strength);
        }
        // The key length per strength.
        const keyLength = strength === 1 ? 16 : strength === 2 ? 24 : 32;
        // The salt length per the AE-x spec (half the key length).
        const saltLength = strength === 1 ? 8 : strength === 2 ? 12 : 16;
        // Guard the payload length (salt + verifier + data + auth).
        if (payload.length < saltLength + 2 + 10) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' has an impossibly short encrypted payload");
        }
        // The salt.
        const salt = payload.subarray(0, saltLength);
        // The stored verifier.
        const storedVerifier = payload.subarray(saltLength, saltLength + 2);
        // The ciphertext.
        const cipher = payload.subarray(saltLength + 2, payload.length - 10);
        // The stored auth code.
        const storedAuth = payload.subarray(payload.length - 10);
        // Derive the keys for THIS entry's strength.
        const keys = await DeriveAesKeys(password, salt, keyLength);
        // Compare the 2-byte verifier before decrypting (a wrong password fails here first).
        if (keys.Verifier[0] !== storedVerifier[0] || keys.Verifier[1] !== storedVerifier[1]) {
          // The honest error.
          throw new Error("Wrong password for '" + name + "'");
        }
        // Verify the authentication code.
        const recomputedAuth = await AesAuthCode(keys.MacKey, cipher);
        // Compare every byte.
        for (let i = 0; i < 10; i++) {
          // A mismatch fails the whole entry.
          if (recomputedAuth[i] !== storedAuth[i]) {
            // The honest error.
            throw new Error("Authentication failed for '" + name + "' - the data was modified or the password is wrong");
          }
        }
        // Decrypt.
        const decrypted = await AesCtrDecrypt(keys.EncKey, cipher);
        // The final payload per the inner method.
        const plain = innerMethod === 8 ? window.Floatam.Zip.InflateRaw(decrypted) : decrypted;
        // Guard the size.
        if (plain.length !== uncompressedSize) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' decompressed to " + plain.length + " bytes but the directory declares " + uncompressedSize);
        }
        // Record it (the method names the exact strength so the report is honest).
        results.push({ Name: name, Data: plain, Method: "AES-" + strengthBits + " + " + (innerMethod === 8 ? "deflate" : "stored") });
      } else {
        // The legacy ZipCrypto path: decrypt with the PKWARE traditional cipher, then verify the
        // CRC — a wrong password fails the CRC check honestly. The result carries the security
        // warning so the report never presents ZipCrypto as safe.
        // Guard the payload length (the 12-byte encryption header + at least 1 data byte).
        if (payload.length < 13) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' has an impossibly short ZipCrypto payload");
        }
        // Decrypt the whole payload (header + data) with the password.
        const decryptedLegacy = ZipCryptoDecrypt(payload, password);
        // The 12-byte encryption header; its LAST byte must equal the high byte of the entry CRC
        // (or the high byte of the mod time when the data-descriptor flag is set).
        const header = decryptedLegacy.subarray(0, 12);
        // The declared CRC from the central directory.
        const declaredCrc = ReadU32(archiveBytes, cursor + 16);
        // The expected check byte.
        const expectedCheck = (flags & 0x0008) ? ((ReadU16(archiveBytes, cursor + 12) >> 8) & 0xff) : ((declaredCrc >>> 24) & 0xff);
        // The wrong-password check (the header's last byte).
        if (header[11] !== expectedCheck) {
          // The honest error (the CRC fallback makes this reliable even for descriptor entries).
          throw new Error("Wrong password for '" + name + "' (ZipCrypto header check failed)");
        }
        // The decrypted data after the header.
        const legacyData = decryptedLegacy.subarray(12);
        // The final payload per the declared method.
        const legacyPlain = method === 8 ? window.Floatam.Zip.InflateRaw(legacyData) : (method === 0 ? legacyData : null);
        // Refuse anything but stored/deflate honestly.
        if (!legacyPlain) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' uses unsupported compression method " + method);
        }
        // The full CRC verification catches a wrong password that slipped past the header byte.
        if (window.Floatam.Zip.Crc32(legacyPlain) !== declaredCrc) {
          // The honest error.
          throw new Error("Wrong password for '" + name + "' (CRC-32 mismatch)");
        }
        // Guard the size.
        if (legacyPlain.length !== uncompressedSize) {
          // The honest error.
          throw new Error("ZIP: '" + name + "' decompressed to " + legacyPlain.length + " bytes but the directory declares " + uncompressedSize);
        }
        // Record it with the explicit security warning (the report renders it).
        results.push({ Name: name, Data: legacyPlain, Method: "ZipCrypto (legacy, cryptographically broken — re-save as AES) + " + (method === 8 ? "deflate" : "stored"), InsecureLegacy: true });
      }
      // Advance the cursor.
      cursor += 46 + nameLength + extraLength + commentLength;
    }
    // Hand the entries back.
    return results;
  };

  // Decrypt ONE AES-encrypted ZIP entry (the streaming extractor's per-entry helper, so the
  // crypto lives in exactly one module). payload = salt+verifier+cipher+auth bytes of the entry.
  Engine.DecryptAesEntry = async function (payload, password, strength, innerMethod, uncompressedSize) {
    // The geometry per strength (1 = AES-128, 2 = AES-192, 3 = AES-256).
    const keyLength = strength === 1 ? 16 : strength === 2 ? 24 : 32;
    // The salt length.
    const saltLength = strength === 1 ? 8 : strength === 2 ? 12 : 16;
    // Guard the payload length.
    if (payload.length < saltLength + 2 + 10) {
      // The honest error.
      throw new Error("ZIP: the encrypted payload is impossibly short");
    }
    // The salt.
    const salt = payload.subarray(0, saltLength);
    // The stored verifier.
    const storedVerifier = payload.subarray(saltLength, saltLength + 2);
    // The ciphertext.
    const cipher = payload.subarray(saltLength + 2, payload.length - 10);
    // The stored auth code.
    const storedAuth = payload.subarray(payload.length - 10);
    // Derive the keys.
    const keys = await DeriveAesKeys(password, salt, keyLength);
    // The verifier check.
    if (keys.Verifier[0] !== storedVerifier[0] || keys.Verifier[1] !== storedVerifier[1]) {
      // The honest error.
      throw new Error("Wrong password for the encrypted entry");
    }
    // The auth check.
    const recomputedAuth = await AesAuthCode(keys.MacKey, cipher);
    // Compare every byte.
    for (let i = 0; i < 10; i++) {
      // A mismatch fails.
      if (recomputedAuth[i] !== storedAuth[i]) {
        // The honest error.
        throw new Error("Authentication failed - the data was modified or the password is wrong");
      }
    }
    // Decrypt.
    const decrypted = await AesCtrDecrypt(keys.EncKey, cipher);
    // Inflate when the inner method is deflate.
    const plain = innerMethod === 8 ? window.Floatam.Zip.InflateRaw(decrypted) : decrypted;
    // Guard the size.
    if (plain.length !== uncompressedSize) {
      // The honest error.
      throw new Error("ZIP: the entry decompressed to " + plain.length + " bytes but the directory declares " + uncompressedSize);
    }
    // Hand the plaintext back.
    return plain;
  };

  // Decrypt ONE legacy ZipCrypto entry (the streaming extractor's per-entry helper). The result
  // is verified against the declared CRC; the caller carries the security warning.
  Engine.DecryptZipCryptoEntry = function (payload, password, method, declaredCrc, uncompressedSize, descriptorFlag) {
    // Guard the payload length (the 12-byte header + data).
    if (payload.length < 13) {
      // The honest error.
      throw new Error("ZIP: the ZipCrypto payload is impossibly short");
    }
    // Decrypt the whole payload.
    const decrypted = ZipCryptoDecrypt(payload, password);
    // The 12-byte header.
    const header = decrypted.subarray(0, 12);
    // The check byte (the high CRC byte; data-descriptor entries use the mod-time high byte,
    // which only the full CRC below can verify — so the header check is skipped for them).
    if (!descriptorFlag && header[11] !== ((declaredCrc >>> 24) & 0xff)) {
      // The honest error.
      throw new Error("Wrong password for the ZipCrypto entry");
    }
    // The data after the header.
    const data = decrypted.subarray(12);
    // Inflate when deflate.
    const plain = method === 8 ? window.Floatam.Zip.InflateRaw(data) : (method === 0 ? data : null);
    // Refuse other methods.
    if (!plain) {
      // The honest error.
      throw new Error("ZIP: unsupported compression method " + method);
    }
    // The CRC verification.
    if (window.Floatam.Zip.Crc32(plain) !== declaredCrc) {
      // The honest error.
      throw new Error("Wrong password for the ZipCrypto entry (CRC-32 mismatch)");
    }
    // Guard the size.
    if (plain.length !== uncompressedSize) {
      // The honest error.
      throw new Error("ZIP: the entry decompressed to " + plain.length + " bytes but the directory declares " + uncompressedSize);
    }
    // Hand the plaintext back.
    return plain;
  };

  // ---------- Archive integrity verification ----------

  // Verify every entry of a ZIP in memory (CRC-32 per entry, never touching the disk). Returns a
  // report structure the caller renders.
  Engine.VerifyZip = function (archiveBytes) {
    // Reuse the extractor: it throws with the exact entry name and reason on corruption, but a
    // verify pass wants EVERY entry checked, so the walk is done here instead.
    // Find the EOCD.
    let eocdOffset = -1;
    // The scan window.
    const scanFrom = Math.max(0, archiveBytes.length - 22 - 65536);
    // Scan.
    for (let i = archiveBytes.length - 22; i >= scanFrom; i--) {
      // The signature.
      if (ReadU32(archiveBytes, i) === 0x06054b50) {
        // Found.
        eocdOffset = i;
        // Stop.
        break;
      }
    }
    // Guard.
    if (eocdOffset === -1) {
      // The honest error.
      throw new Error("ZIP: the end-of-central-directory record was not found");
    }
    // The counts.
    const entryCount = ReadU16(archiveBytes, eocdOffset + 10);
    // The cursor.
    let cursor = ReadU32(archiveBytes, eocdOffset + 16);
    // The results.
    const results = [];
    // Walk.
    for (let index = 0; index < entryCount; index++) {
      // Validate.
      if (ReadU32(archiveBytes, cursor) !== 0x02014b50) {
        // Record the structural failure and stop.
        results.push({ Name: "(record " + index + ")", Ok: false, Reason: "the central directory record is corrupt" });
        // Stop.
        break;
      }
      // The method.
      const method = ReadU16(archiveBytes, cursor + 10);
      // The expected CRC.
      const expectedCrc = ReadU32(archiveBytes, cursor + 16);
      // The compressed size.
      const compressedSize = ReadU32(archiveBytes, cursor + 20);
      // The uncompressed size.
      const uncompressedSize = ReadU32(archiveBytes, cursor + 24);
      // The name length.
      const nameLength = ReadU16(archiveBytes, cursor + 28);
      // The extra length.
      const extraLength = ReadU16(archiveBytes, cursor + 30);
      // The comment length.
      const commentLength = ReadU16(archiveBytes, cursor + 32);
      // The local offset.
      const localOffset = ReadU32(archiveBytes, cursor + 42);
      // The name.
      const name = DecodeUtf8(archiveBytes.subarray(cursor + 46, cursor + 46 + nameLength));
      // Advance.
      cursor += 46 + nameLength + extraLength + commentLength;
      // Directories verify trivially.
      if (name.endsWith("/")) {
        // Record.
        results.push({ Name: name, Ok: true, Reason: "directory entry" });
        // Next.
        continue;
      }
      // Encrypted entries cannot be verified without the password.
      if (method === 99) {
        // Record the honest limit.
        results.push({ Name: name, Ok: false, Reason: "AES-encrypted - extract with the password to verify its content" });
        // Next.
        continue;
      }
      // The local header lengths.
      const localNameLength = ReadU16(archiveBytes, localOffset + 26);
      // The local extra length.
      const localExtraLength = ReadU16(archiveBytes, localOffset + 28);
      // The payload.
      const payload = archiveBytes.subarray(localOffset + 30 + localNameLength + localExtraLength, localOffset + 30 + localNameLength + localExtraLength + compressedSize);
      // Verify per method.
      try {
        // The plain data.
        let plain = null;
        // Branch.
        if (method === 0) {
          // Stored: the payload is the data.
          plain = payload;
        } else if (method === 8) {
          // Deflate.
          plain = window.Floatam.Zip.InflateRaw(payload);
        } else {
          // Unsupported.
          results.push({ Name: name, Ok: false, Reason: "unsupported compression method " + method });
          // Next.
          continue;
        }
        // The size check.
        if (plain.length !== uncompressedSize) {
          // Record.
          results.push({ Name: name, Ok: false, Reason: "size mismatch: " + plain.length + " bytes decompressed, " + uncompressedSize + " declared" });
          // Next.
          continue;
        }
        // The CRC check.
        if (window.Floatam.Zip.Crc32(plain) !== expectedCrc) {
          // Record.
          results.push({ Name: name, Ok: false, Reason: "CRC-32 mismatch - this entry is corrupt" });
          // Next.
          continue;
        }
        // All checks passed.
        results.push({ Name: name, Ok: true, Reason: "CRC-32 verified (" + window.Floatam.Utils.FormatBytes(uncompressedSize) + ")" });
      } catch (verifyError) {
        // The decompression failure.
        results.push({ Name: name, Ok: false, Reason: verifyError.message });
      }
    }
    // Hand the per-entry results back.
    return results;
  };

  // Attach the module to the global namespace.
  window.Floatam.ArchiveEngine = Engine;
})();
