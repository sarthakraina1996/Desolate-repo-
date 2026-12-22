; The Bright Board installer. Installs for the person running it, so no administrator is needed.
; Programs go to  %LOCALAPPDATA%\Programs\Bright Board  and are replaced by an update.
; Boards and settings live in  %LOCALAPPDATA%\Bright Board  and are never touched by one.
Unicode true
!ifdef QUICK ; for trying it out: bigger, but built in seconds
SetCompressor zlib
!else
SetCompressor /SOLID lzma
!endif
!include MUI2.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include x64.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BrightBoard"
Name "Bright Board"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Bright Board"
RequestExecutionLevel user
BrandingText "Bright Board ${VERSION} by BrainADZ Live${LABEL}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Bright Board"
VIAddVersionKey FileDescription "Bright Board installer${LABEL}"
VIAddVersionKey CompanyName "BrainADZ Live"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "BrainADZ Live"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEPAGE_TITLE "Bright Board ${VERSION}${LABEL}"
!define MUI_WELCOMEPAGE_TEXT "An interactive whiteboard for classrooms and teams, by BrainADZ Live.$\r$\n$\r$\nBright Board is installed for you only and works without an internet connection. If it is already installed, this updates it and keeps your boards.$\r$\n$\r$\nFor laptops, tablets and panels with Windows 10 or 11."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Bright Board.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Bright Board"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Bright Board needs 64-bit Windows 10 or 11." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Bright Board"
  ; An open Bright Board is stopped properly before its files are replaced.
  ${If} ${FileExists} "$INSTDIR\app\desktop\launcher.js"
    DetailPrint "Closing Bright Board"
    nsExec::Exec '"$INSTDIR\app\runtime\node.exe" --disable-warning=ExperimentalWarning "$INSTDIR\app\desktop\launcher.js" stop'
    Pop $0
    ; Its window closes by itself a moment later; wait until its files are free.
    StrCpy $1 0
    ${Do}
      ClearErrors
      FileOpen $2 "$INSTDIR\Bright Board.exe" a
      ${IfNot} ${Errors}
        FileClose $2
        FileOpen $2 "$INSTDIR\app\runtime\node.exe" a
        ${IfNot} ${Errors}
          FileClose $2
          ${Break}
        ${EndIf}
      ${EndIf}
      IntOp $1 $1 + 1
      Sleep 250
    ${LoopUntil} $1 > 80
  ${EndIf}
  RMDir /r "$INSTDIR\app"
  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "Some files could not be written. Close every Bright Board window and run this again. Your boards are safe." /SD IDOK
    Abort
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Bright Board"
  CreateShortcut "$SMPROGRAMS\Bright Board\Bright Board.lnk" "$INSTDIR\Bright Board.exe"
  CreateShortcut "$SMPROGRAMS\Bright Board\Back up Bright Board.lnk" "$INSTDIR\Bright Board.exe" "backup"
  CreateShortcut "$SMPROGRAMS\Bright Board\Setup guide.lnk" "$INSTDIR\Setup guide.txt"
  CreateShortcut "$DESKTOP\Bright Board.lnk" "$INSTDIR\Bright Board.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Bright Board"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "BrainADZ Live"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Bright Board.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec '"$INSTDIR\app\runtime\node.exe" --disable-warning=ExperimentalWarning "$INSTDIR\app\desktop\launcher.js" stop'
  Pop $0
  Sleep 4000
  ; Only what the installer put there, never the whole folder blindly.
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Bright Board.exe"
  Delete "$INSTDIR\Setup guide.txt"
  Delete "$INSTDIR\Third-party notices.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  RMDir /r "$SMPROGRAMS\Bright Board"
  Delete "$DESKTOP\Bright Board.lnk"
  DeleteRegKey HKCU "${KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON1 "Keep your boards and settings on this computer?$\r$\n$\r$\nChoose Yes to keep them for the next time you install Bright Board. Choose No to delete them for good." /SD IDYES IDYES keep
  MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Delete every board, account and setting of Bright Board on this computer? This cannot be undone." /SD IDNO IDNO keep
  RMDir /r "$LOCALAPPDATA\Bright Board"
  keep:
SectionEnd
