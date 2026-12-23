; installer.nsh — the NSIS include for the Floatam Windows installer.
; Carried in version control because the package.json build block references it.
; The assisted installer replaces an older build in place and preserves user data on uninstall.
; The install is PER-USER (oneClick:false, no perMachine): every registry write stays under HKCU —
; writing HKLM/HKCR from a per-user installer fails unelevated and pollutes machine-wide hives.

!macro customInstall
  ; Write the uninstall-time data-preservation keys (deleteAppDataOnUninstall is false in the build block).
  WriteRegStr HKCU "Software\Floatam" "InstallPath" "$INSTDIR"
  ; Register the "floatam://" deep link under the per-user classes hive (HKCU\Software\Classes —
  ; the per-user equivalent of HKCR that a non-elevated installer is actually allowed to write).
  WriteRegStr HKCU "Software\Classes\floatam" "" "URL:Floatam Protocol"
  WriteRegStr HKCU "Software\Classes\floatam" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\floatam\shell\open\command" "" '"$INSTDIR\Floatam.exe" "%1"'
!macroend

!macro customUnInstall
  ; Remove the deep-link registration on uninstall.
  DeleteRegKey HKCU "Software\Classes\floatam"
  ; Remove the per-user keys.
  DeleteRegKey HKCU "Software\Floatam"
!macroend
