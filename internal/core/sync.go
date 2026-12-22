package core

type Action int

const (
	Nothing Action = iota
	RestoreFromCloud
	UploadLocal
	Conflict
)

func Decide(base *string, local Index, cloud *string) Action {
	if cloud == nil {
		// Não há versão na nuvem: nada a restaurar, só a enviar.
		if len(local.Files) == 0 {
			return Nothing
		}
		return UploadLocal
	}
	digest := local.Digest()
	localChanged := len(local.Files) != 0
	if base != nil {
		localChanged = *base != digest
	}
	cloudChanged := base == nil || *cloud != *base
	switch {
	case !localChanged && !cloudChanged:
		return Nothing
	case !localChanged:
		return RestoreFromCloud
	case !cloudChanged:
		return UploadLocal
	case *cloud == digest:
		return Nothing
	default:
		return Conflict
	}
}
