# 0015. Envio automático de saves alterados fora do app e conflito ao fechar

- Status: Aceito
- Data: 2026-12-23

## Contexto

- O app só sincronizava ao abrir e fechar um jogo por ele. Um jogo aberto por fora ficava sem cópia, e a interface continuava mostrando "Sincronizado", porque olhava apenas as datas do próprio app.
- Ao fechar o jogo, o app enviava o save sem conferir se a pasta tinha recebido a versão de outro PC durante a partida. Um teste mostrou a consequência: o outro PC trocava o próprio progresso por essa versão sem perguntar. A versão antiga ficava só em `snapshots/`.

## Decisão

- Antes de enviar ao fechar, o app compara `head.json` com a base do início da partida. Se outro PC publicou uma versão diferente, nada é enviado nem trocado: a trava é solta e o usuário escolhe. A escolha pode ser feita sem abrir o jogo.
- Nos jogos sincronizados pela loja vale a [ADR 0014](0014-saves-de-jogos-de-lojas.md): a cópia da última partida continua virando a versão atual.
- Com o app aberto, inclusive na bandeja, os saves são conferidos a cada minuto. O estado mostrado na interface vem dessa comparação. Os hashes só são recalculados quando o nome, o tamanho ou a data de algum arquivo muda.
- Um save alterado fora do app é enviado sozinho, com todas estas condições:
  - este PC já sincronizou o jogo nesta pasta;
  - só este lado mudou;
  - os arquivos não mudam há 2 minutos, e nenhum processo da pasta do jogo está aberto;
  - nenhum arquivo da versão atual sumiu. Uma desinstalação pode apagar parte do save, e enviar o resto o levaria aos outros PCs.
- O envio automático nunca restaura um save. Versões de outros PCs continuam entrando ao abrir o jogo.
- Uma trava deste PC sem sinal há 10 minutos conta como sobra de uma queda e não impede o envio.

## Alternativas

- Observar as pastas pelo sistema de arquivos: reage mais rápido, mas exige um mecanismo por sistema e ainda precisa esperar o save parar de mudar.
- Só avisar e esperar o usuário enviar: mantém a proteção dependente de lembrar.
- Enviar a versão local ao fechar sem torná-la a atual: a deixaria visível nos outros PCs, mas as versões antigas do app não saberiam que há uma escolha pendente.

## Consequências

- Enquanto a escolha está pendente, o progresso deste PC existe só nele.
- Jogos que apagam arquivos de save antigos ficam como "Save não enviado" até o usuário enviar ou jogar pelo app.
- Cada envio automático cria uma versão. Com o limite da [ADR 0013](0013-limite-opcional-de-versoes.md), ele também conta para a limpeza.
- Com o app fechado, nada é conferido. Abrir junto com o sistema cobre esse caso.
- A conferência e a gravação de `head.json` não são atômicas entre PCs. Duas gravações quase simultâneas ainda dependem da cópia de conflito do serviço de nuvem ([ADR 0012](0012-base-ligada-a-pasta-e-conflitos-do-servico-de-nuvem.md)).
