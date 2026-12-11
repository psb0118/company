; CORPORATE EMPIRE NSIS customization
; Save data lives in %APPDATA%\corporate-empire and is NOT removed on uninstall.
!macro customInstall
  DetailPrint "CORPORATE EMPIRE is installing to $INSTDIR"
!macroend

!macro customUnInstall
  MessageBox MB_YESNO|MB_ICONQUESTION "Delete save data too?$\n$\nLocation: $APPDATA\corporate-empire" IDNO SkipDataDelete
  RMDir /r "$APPDATA\corporate-empire"
  SkipDataDelete:
!macroend
