//go:build !windows

package main

import "os"

// criadoEm usa a última mudança na pasta: nem todo sistema de arquivos do Linux guarda a criação.
func criadoEm(info os.FileInfo) int64 { return info.ModTime().Unix() }
