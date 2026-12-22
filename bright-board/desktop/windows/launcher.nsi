; "Bright Board.exe": runs the launcher script without a console window and shows its message
; if something went wrong. Built by build.js.
Unicode true
!include FileFunc.nsh
!include LogicLib.nsh
Name "Bright Board"
OutFile "${OUT}"
Icon "${ICON}"
RequestExecutionLevel user
SilentInstall silent
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Bright Board"
VIAddVersionKey FileDescription "Bright Board"
VIAddVersionKey CompanyName "BrainADZ Live"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "BrainADZ Live"

Var text
; The message file is UTF-16, the only kind NSIS reads letter for letter.
!macro ReadMessage
  StrCpy $text ""
  ClearErrors
  FileOpen $1 "$9" r
  ${IfNot} ${Errors}
    ${Do}
      ClearErrors
      FileReadUTF16LE $1 $2
      ${If} ${Errors}
        ${Break}
      ${EndIf}
      StrCpy $text "$text$2"
    ${Loop}
    FileClose $1
  ${EndIf}
!macroend

Section
  ${GetParameters} $R0
  GetTempFileName $9
  System::Call 'kernel32::SetEnvironmentVariable(t "BB_SAY", t "$9")'
  nsExec::Exec '"$EXEDIR\app\runtime\node.exe" --disable-warning=ExperimentalWarning "$EXEDIR\app\desktop\launcher.js" $R0'
  Pop $0
  ; $9 holds what this run had to say, and nobody else's.
  ${If} $0 != 0
    !insertmacro ReadMessage
    ${If} $text == ""
      StrCpy $text "Bright Board could not start. Install it again; your boards are kept."
    ${EndIf}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$text"
    SetErrorLevel 1
  ${Else}
    !insertmacro ReadMessage
    ${If} $text != ""
      MessageBox MB_OK|MB_ICONINFORMATION "$text"
    ${EndIf}
  ${EndIf}
  Delete $9
SectionEnd
