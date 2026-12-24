package core

import (
	"errors"
	"os"
	"syscall"
	"time"
)

// WriteFileAtomic grava num arquivo temporário e o renomeia, para uma queda nunca deixar o arquivo
// pela metade. Repete a troca porque o OneDrive e o antivírus podem abrir o destino por instantes.
func WriteFileAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := retryFile(func() error { return os.WriteFile(tmp, data, 0644) }); err != nil {
		return err
	}
	return retryFile(func() error { return os.Rename(tmp, path) })
}

// Repete somente erros de acesso ou compartilhamento, como o núcleo Rust.
func retryFile(op func() error) error {
	for attempts := 0; ; attempts++ {
		err := op()
		if err == nil || attempts == 8 || !(errors.Is(err, os.ErrPermission) || errors.Is(err, syscall.Errno(32)) || errors.Is(err, syscall.Errno(33))) {
			return err
		}
		time.Sleep(250 * time.Millisecond)
	}
}
