package main

import "golang.org/x/sys/windows/registry"

func textoDoRegistro(raiz registry.Key, caminho, nome string) string {
	k, err := registry.OpenKey(raiz, caminho, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, err := k.GetStringValue(nome)
	if err != nil {
		return ""
	}
	return v
}

func steamDoRegistro() string {
	return textoDoRegistro(registry.CURRENT_USER, `Software\Valve\Steam`, "SteamPath")
}

func epicDoRegistro() string {
	return textoDoRegistro(registry.LOCAL_MACHINE, `SOFTWARE\WOW6432Node\Epic Games\EpicGamesLauncher`, "AppDataPath")
}
