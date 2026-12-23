package lojas

import "strings"

// vdf é um bloco do formato de texto da Valve: cada chave tem um texto ou outro bloco.
type vdf map[string]any

func (v vdf) texto(chave string) string {
	s, _ := v[strings.ToLower(chave)].(string)
	return s
}

func (v vdf) bloco(chave string) vdf {
	b, _ := v[strings.ToLower(chave)].(vdf)
	return b
}

// lerVDF lê arquivos .vdf e .acf em texto. As chaves ficam em minúsculas, porque a Steam varia a
// grafia. Um arquivo cortado devolve o que deu para ler.
func lerVDF(texto string) vdf {
	raiz := vdf{}
	pilha := []vdf{raiz}
	var chave *string
	for i := 0; i < len(texto); {
		c := texto[i]
		topo := pilha[len(pilha)-1]
		switch {
		case c == '/' && i+1 < len(texto) && texto[i+1] == '/':
			for i < len(texto) && texto[i] != '\n' {
				i++
			}
		case c == '{':
			i++
			b := vdf{}
			if chave != nil {
				topo[strings.ToLower(*chave)] = b
				chave = nil
			}
			pilha = append(pilha, b)
		case c == '}':
			i++
			chave = nil
			if len(pilha) > 1 {
				pilha = pilha[:len(pilha)-1]
			}
		case c == '"':
			var s strings.Builder
			for i++; i < len(texto) && texto[i] != '"'; i++ {
				if texto[i] == '\\' && i+1 < len(texto) {
					i++
					switch texto[i] {
					case 'n':
						s.WriteByte('\n')
					case 't':
						s.WriteByte('\t')
					default:
						s.WriteByte(texto[i])
					}
					continue
				}
				s.WriteByte(texto[i])
			}
			i++
			valor := s.String()
			if chave == nil {
				chave = &valor
			} else {
				topo[strings.ToLower(*chave)] = valor
				chave = nil
			}
		default:
			i++
		}
	}
	return raiz
}
