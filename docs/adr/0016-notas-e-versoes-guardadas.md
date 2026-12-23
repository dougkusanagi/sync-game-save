# 0016. Notas das versões e versões guardadas

- Status: Aceito
- Data: 2026-12-23

## Contexto

- A lista de versões mostrava só a data e o PC. Isso não bastava para escolher qual restaurar.
- O limite opcional de versões ([ADR 0013](0013-limite-opcional-de-versoes.md)) apaga pela idade, sem separar uma versão importante das outras. O envio automático ([ADR 0015](0015-envio-automatico-e-conflito-ao-fechar.md)) cria mais versões e chega antes ao limite.
- Um snapshot nunca muda depois de criado ([ADR 0003](0003-formato-da-pasta-da-nuvem.md)), então o nome não pode ficar dentro dele.

## Decisão

- Cada versão pode ter uma nota em `<jogo>/notas/<versão>.json`, na pasta de sincronização, com `name`, `kept` e `playtime_secs`. A nota vale para todos os PCs.
- Uma versão guardada (`kept`) não é apagada pela limpeza e não conta no limite. O nome é opcional e só existe em versões guardadas.
- `playtime_secs` é o tempo de jogo registrado no PC que criou a versão, naquele momento. O app o grava ao enviar o save. As versões antigas ficam sem ele.
- Se alguma nota não puder ser lida, a limpeza daquele jogo não apaga nada e a falha vai para o registro.
- O tamanho vem dos dados dos arquivos no disco, sem ler o conteúdo, para o serviço de nuvem não baixar versões que só existem online.

## Alternativas

- Um único arquivo com todas as notas do jogo: dois PCs editando ao mesmo tempo criariam uma cópia de conflito com notas de várias versões.
- Guardar no banco local: o nome e a proteção não chegariam aos outros PCs, e a limpeza deles apagaria a versão.
- Guardar no `index.json` do snapshot: quebraria a regra de que ele nunca muda.

## Consequências

- Versões do app anteriores a esta ignoram as notas. Num PC desatualizado e com limite ligado, a limpeza ainda pode apagar uma versão guardada; todos os PCs precisam da atualização.
- A proteção só vale em outro PC depois que o serviço de nuvem entregar a nota a ele.
- Versões guardadas ocupam espaço até o usuário deixar de guardá-las.
