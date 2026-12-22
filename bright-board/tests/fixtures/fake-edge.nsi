; Stands in for Microsoft Edge in the Windows package check: writes down how it was started and
; stays "open" until the file close.txt appears beside it.
Unicode true
Name "msedge"
OutFile "${OUT}"
RequestExecutionLevel user
SilentInstall silent
!include LogicLib.nsh
!include FileFunc.nsh
Section
  ${GetParameters} $0
  FileOpen $1 "$EXEDIR\opened.txt" a
  FileSeek $1 0 END
  FileWrite $1 "$0$\r$\n"
  FileClose $1
  ${Do}
    Sleep 200
    ${If} ${FileExists} "$EXEDIR\close.txt"
      ${Break}
    ${EndIf}
  ${Loop}
SectionEnd
