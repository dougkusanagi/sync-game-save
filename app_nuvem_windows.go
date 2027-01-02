//go:build windows

package main

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var cfGetPlaceholderInfo = windows.NewLazySystemDLL("cldapi.dll").NewProc("CfGetPlaceholderInfo")

// situacaoNaNuvem pergunta ao Windows se o serviço de nuvem já enviou o arquivo. Vale para os que usam os
// arquivos sob demanda do Windows, como o OneDrive.
func situacaoNaNuvem(caminho string) situacaoArquivo {
	if cfGetPlaceholderInfo.Find() != nil {
		return arquivoSemServico
	}
	nome, err := windows.UTF16PtrFromString(caminho)
	if err != nil {
		return arquivoSemServico
	}
	// Só atributos, e sem seguir o ponteiro: nada é baixado.
	h, err := windows.CreateFile(nome, windows.FILE_READ_ATTRIBUTES, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return arquivoSemServico
	}
	defer windows.CloseHandle(h)
	// CF_PLACEHOLDER_BASIC_INFO: o segundo campo diz se está em dia. O identificador do fim tem até 4 KB.
	var info struct {
		fixado, emDia uint32
		resto         [1200]uint64
	}
	var lidos uint32
	hr, _, _ := cfGetPlaceholderInfo.Call(uintptr(h), 0, uintptr(unsafe.Pointer(&info)), unsafe.Sizeof(info), uintptr(unsafe.Pointer(&lidos)))
	switch {
	case hr != 0:
		return arquivoSemServico
	case info.emDia == 1:
		return arquivoEnviado
	}
	return arquivoPendente
}
