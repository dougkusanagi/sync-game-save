package main

import (
	"os"
	"syscall"
)

// criadoEm é quando a pasta foi criada neste disco.
func criadoEm(info os.FileInfo) int64 {
	if d, ok := info.Sys().(*syscall.Win32FileAttributeData); ok {
		return d.CreationTime.Nanoseconds() / 1e9
	}
	return info.ModTime().Unix()
}
