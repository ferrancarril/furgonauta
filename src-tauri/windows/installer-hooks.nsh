; Ganchos del instalador de Windows. Tauri los mete en su plantilla de NSIS (bundle > windows > nsis >
; installerHooks en tauri.conf.json). El archivo va en UTF-8 con BOM para que NSIS lea bien los acentos.

; Al actualizar desde la app, la app abre este instalador y se cierra en ese mismo momento. Justo
; después de este gancho, el instalador pregunta a Windows si alguien está usando furgonauta.exe; si
; la app vieja aún no ha acabado de cerrarse, Windows puede contestar que no hay permiso para cerrarla
; y la instalación se anula («Permisos insuficientes para cerrar Furgonauta»). Así que, al actualizar,
; primero esperamos (hasta 20 segundos) a que el furgonauta.exe viejo quede libre: mientras un programa
; está abierto, Windows no deja abrir su .exe para escribir.
!macro NSIS_HOOK_PREINSTALL
  ${If} $UpdateMode = 1
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Push $R8
    Push $R9
    DetailPrint "Esperando a que se cierre la versión anterior…"
    StrCpy $R9 0
    ${Do}
      ClearErrors
      ; "a" abre sin borrar nada; solo sirve para saber si el archivo está libre.
      FileOpen $R8 "$INSTDIR\${MAINBINARYNAME}.exe" a
      ${IfNot} ${Errors}
        FileClose $R8
        ${Break}
      ${EndIf}
      IntOp $R9 $R9 + 1
      ${If} $R9 >= 40
        ${Break}
      ${EndIf}
      Sleep 500
    ${Loop}
    Pop $R9
    Pop $R8
  ${EndIf}
!macroend
