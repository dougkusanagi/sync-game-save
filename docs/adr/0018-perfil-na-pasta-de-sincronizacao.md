# 0018. Perfil do usuário em banco local, juntado por arquivos na pasta de sincronização

- Status: Aceito
- Data: 2026-12-24

## Contexto

- O tempo de jogo ficava só no `library.db` de cada PC. As conquistas marcadas à mão e as notas, previstas no plano, também precisam valer em todos os PCs.
- O `library.db` guarda caminhos deste PC, e versões antigas do app recusam um esquema mais novo dele.
- Um SQLite em uso dentro do OneDrive ou similar pode ser corrompido ([ADR 0003](0003-formato-da-pasta-da-nuvem.md)).
- O plano previa uma conta na Cloudflare para esses dados. O usuário já tem uma pasta de sincronização e a administra.

## Decisão

- O perfil fica em `perfil.db`, na pasta de dados do app. Ele nunca vai para a nuvem.
- Cada PC grava só `SyncGameSave/perfil/<ID do PC>.json`, com tudo o que conhece, inclusive o que recebeu dos outros. O app lê todos os `.json` da pasta, também as cópias de conflito do serviço de nuvem. Repetir a leitura ou trocar a ordem não muda o resultado.
- **Tempo de jogo:** um contador por jogo e por PC, que só cresce. A tela mostra a soma. O `library.db` continua recebendo o tempo deste PC, e o app leva a diferença ao perfil.
- **Itens** (conquistas marcadas, notas): vale a alteração mais recente; em empate, o maior ID de PC. O valor que perde fica em `itens_anteriores`, no banco local. Exclusões são marcadas, para o item não voltar por outro PC.
- O jogo é identificado pela pasta dele na nuvem, em minúsculas, como já ocorre com os saves. O número da loja não serve: o mesmo jogo pode estar ligado à Epic num PC e adicionado à mão no outro.
- O ID do PC fica em `settings` (`perfil_pc`), com o nome da máquina. Se o nome não confere, o app cria outro ID: a pasta de dados foi copiada para outro computador.
- O arquivo tem um número de formato. O app não usa nem substitui arquivos de um formato mais novo.

## Alternativas

- Conta e banco na Cloudflare: não dependeria da pasta, mas exigiria servidor, convites, login, administração e cuidado com dados de terceiros.
- Copiar o banco para a pasta: dois PCs criariam versões diferentes do mesmo arquivo, e uma apagaria a outra.
- Um só arquivo para todos os PCs: criaria cópias de conflito a cada uso simultâneo.
- Um arquivo por alteração: juntaria igual, mas encheria a pasta de arquivos pequenos.

## Consequências

- A pasta também serve de backup: um PC novo ou formatado recupera os dados ao apontá-la.
- A rapidez depende do serviço de nuvem. O app não consegue saber se ele está parado.
- Quem tem acesso à pasta pode ler os dados. Eles não incluem chaves de API nem contas.
- Apontar a pasta de outra pessoa mistura o tempo de jogo dela com o seu, e não há como desfazer pela interface.
- Remover um jogo da biblioteca não apaga o tempo dele. Trocar o nome da máquina deixa um ID antigo na pasta; a soma continua certa.
- PCs com versões anteriores do app não leem nem gravam o perfil. O tempo deles entra na soma quando forem atualizados.
