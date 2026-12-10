# MASSA BRAWL

Protótipo multiplayer de luta com bonecos de massinha e física engraçada. Feito para navegador de PC e celular. A sala aceita até 8 jogadores.

## O que vem nesta versão
- Arena 3D colorida.
- Bonecos de massinha.
- Movimento, pulo e animações de combate.
- Hitboxes direcionais para socar e agarrar; arremessos só funcionam com um jogador agarrado.
- Animações sincronizadas de soco, agarrão, arremesso, queda e nocaute; três socos ou um arremesso derrubam o jogador temporariamente.
- Controles de teclado e botões para celular.
- Multiplayer por WebSocket, com limite de 8 conexões.

## Como testar no computador
1. Instale o Node.js (versão 18 ou superior): https://nodejs.org/
2. Extraia o ZIP.
3. Abra o terminal dentro da pasta `massa_brawl`.
4. Rode:
   ```bash
   npm install
   npm start
   ```
5. Abra `http://localhost:3000`.

## Como jogar com amigos
O jogo precisa ficar hospedado em um serviço que aceite Node.js e WebSockets (por exemplo, um servidor Node/VPS ou uma plataforma de hospedagem compatível).
- Envie a pasta do projeto para o serviço.
- Configure o comando de inicialização como `npm start`.
- Configure a porta usando a variável `PORT` (a maioria dos serviços faz isso automaticamente).
- Depois de publicar, compartilhe o endereço HTTPS gerado. Todos entram no mesmo endereço e ficam na mesma sala de até 8 pessoas.

**Importante:** este ZIP contém o código-fonte completo do protótipo, mas ainda não está publicado na internet. Não existe um link público de jogo até fazer a hospedagem.

## Controles
PC:
- WASD ou setas: mover
- Espaço: pular
- Clique esquerdo ou F: socar
- E: agarrar
- Q: arremessar

Celular:
- Joystick virtual: mover
- Botões: pular, soco, agarrar e jogar

## Observações
- O Three.js é carregado pelo CDN jsDelivr, então o navegador precisa de internet.
- As hitboxes são validadas no servidor e só acertam jogadores à frente, dentro do alcance. A física ragdoll é visual/animada, não uma simulação física completa.
- Não coloque segredos ou senhas no código.
