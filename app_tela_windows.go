//go:build windows

package main

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var sendInput = user32.NewProc("SendInput")

// lojaEmPrimeiroPlano diz se a janela que recebe a entrada é a da Steam ou a da Epic.
func lojaEmPrimeiroPlano() bool {
	fg, _, _ := getForegroundWnd.Call()
	if fg == 0 {
		return false
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(windows.HWND(fg), &pid); err != nil {
		return false
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, windows.MAX_LONG_PATH)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) != nil {
		return false
	}
	return programaDeLoja(windows.UTF16ToString(buf[:n]))
}

// entradaDeMouse é a estrutura INPUT do Windows para o mouse. Vazia, ela não move nem clica.
type entradaDeMouse struct {
	tipo  uint32
	mouse struct {
		dx, dy          int32
		dados, acao, ms uint32
		extra           uintptr
	}
}

// liberarPrimeiroPlano faz o Windows aceitar o próximo pedido de foco do app. Ele recusa o pedido de
// quem está em segundo plano, e só pisca o ícone na barra de tarefas, a não ser que a última entrada
// tenha vindo do próprio programa.
func liberarPrimeiroPlano() {
	var entrada entradaDeMouse
	sendInput.Call(1, uintptr(unsafe.Pointer(&entrada)), unsafe.Sizeof(entrada))
}
