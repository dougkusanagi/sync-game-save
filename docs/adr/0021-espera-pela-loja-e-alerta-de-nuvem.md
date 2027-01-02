# 0021. Reconhecer a espera pela loja e os saves que não chegam à nuvem

- Status: Aceito
- Data: 2027-01-01

## Contexto

- Um jogo de loja é aberto pela loja ([ADR 0014](0014-saves-de-jogos-de-lojas.md)). Quando a Steam para numa pergunta, como a de falha ao sincronizar a nuvem, o app esperava 5 minutos sem dizer nada. Isso aconteceu em 2027-01-01.
- O app grava os saves numa pasta comum e mostra "Sincronizado" quando eles estão nela. Se o serviço de nuvem estiver fechado, pausado ou sem login, os outros PCs não recebem nada, e o app não percebia.
- Se o app ou o PC fecha durante uma partida, nada registrava que ela não terminou.
- O app só considerava o jogo fechado depois de 15 segundos sem processos, porque alguns jogos fecham e voltam pela loja.

## Decisão

- **Pergunta da Steam:** o app lê `logs/console_log.txt`, só o que foi escrito depois do pedido. Uma linha `GameAction` do jogo com `waiting for user response`, sem outra depois dela por 3 segundos, conta como pergunta. Toda abertura normal tem linhas assim que a própria Steam responde em seguida.
- **Demora:** sem pergunta reconhecida, a interface avisa depois de 45 segundos. Vale também para a Epic, que não oferece um registro equivalente conhecido.
- **Cancelar:** encerra só a espera do app e solta a trava. O pedido continua com a loja.
- **Nuvem:** a cada 5 minutos, o app confere se o programa do OneDrive, do Dropbox ou do Google Drive está aberto, reconhecendo o serviço pelo caminho da pasta. Ele também pergunta ao Windows (`CfGetPlaceholderInfo`) se cada arquivo já foi enviado. Arquivos com menos de 10 minutos não contam, e o alerta só aparece se o problema durar 20 minutos.
- **Partida interrompida:** o início de cada partida fica em `settings` (`partidas_abertas`) e sai quando ela termina. O que sobrar na abertura seguinte vira aviso até o usuário dispensar.
- **Fechamento:** numa partida de pelo menos 1 minuto, o app volta à frente 2 segundos depois de o jogo fechar. O save continua esperando os 15 segundos. Partidas mais curtas esperam tudo, porque é no começo que os jogos reabrem pela loja.

## Alternativas

- Procurar a janela da pergunta pelo título: depende do idioma da Steam e confunde a pergunta com a janela principal.
- Alertar quando um PC passa dias sem novidades: um PC desligado é normal, e o aviso perderia o valor.
- Reduzir os 15 segundos para todos: um jogo que reabre pela loja teria o save enviado no meio da partida.

## Consequências

- O formato do registro da Steam não é documentado. Se mudar, a pergunta deixa de ser reconhecida e sobra o aviso de demora.
- A conferência por arquivo foi verificada no OneDrive. Serviços que não usam os arquivos sob demanda do Windows só têm a conferência do programa aberto.
- Uma pasta de nuvem fora dos caminhos conhecidos, ou sem nenhum arquivo marcado como enviado, não gera alerta.
- Se um jogo reabrir depois de 1 minuto de partida, o app pode aparecer na frente por um instante.
