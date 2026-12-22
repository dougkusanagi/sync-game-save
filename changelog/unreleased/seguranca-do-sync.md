## Adicionado

- Se o save sumir deste PC (por exemplo, ao reinstalar o jogo), o app agora oferece restaurar a versão guardada antes de abrir o jogo.
- Configurações → "Versões guardadas por jogo" permite limitar quantas versões ficam na pasta de sincronização. O padrão continua sendo guardar todas.
- O app pode abrir junto com o sistema, só com o ícone na bandeja (em Configurações).
- "Versões" tem um botão para abrir os backups deste PC.

## Alterado

- Quando dois PCs jogam sem internet e o serviço de nuvem cria uma cópia de conflito, o app pergunta qual save manter, em vez de trocar o deste PC.
- Restaurar um save mantém a data original dos arquivos, que alguns jogos usam para ordenar os saves.
- Abrir o app de novo mostra a janela que já está na bandeja, em vez de criar um segundo app.

## Corrigido

- Renomear um jogo ou mudar a pasta de sincronização não impede mais de abrir o jogo nem esconde as versões guardadas.
- Jogos com "?", "/" ou outros caracteres especiais no nome voltam a sincronizar.
- Dois jogos não podem mais usar a mesma pasta de saves na nuvem.
- Uma trava danificada na pasta de sincronização não impede mais de abrir o jogo.
- Quando o jogo não abre, os outros PCs não o veem mais como em uso.
- O app e o comando `sgs` não mexem mais no mesmo jogo ao mesmo tempo, e `sgs restore` respeita o jogo aberto em outro PC.
- O diálogo de conflito agora diz onde fica o save não escolhido.
