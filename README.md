# PLAYWEB 32

Player web de PlayStation 1 para TV, PC e celular, com a mesma tela do [SNES TV](https://matheuslmsilva.github.io/SNES-TV/). Funciona sem BIOS.

**Abrir:** https://matheuslmsilva.github.io/playweb-32/

## Colocar jogos

Aceita `.7z`, `.zip`, `.chd`, `.pbp`, `.iso` e `.cue` com os `.bin`. O pacote é aberto uma vez e o jogo fica salvo no aparelho.

- **Abrir arquivos…**: escolhe do próprio aparelho. Pode escolher o `.cue` e o `.bin` juntos ou um de cada vez. Jogo de vários discos: selecione todos juntos.
- **Adicionar jogo**: na TV, leia o QR Code com o celular e mande os arquivos.
- **Google Drive**: mostra os jogos do seu Drive (só leitura) e baixa na hora de jogar. `.7z`, `.zip` e `.iso` só aparecem se o nome parecer o de um jogo de PlayStation; um `.cue` precisa dos `.bin` na mesma pasta.
- **Pen drive**: só no app instalado na TV Samsung.

Para excluir: botão amarelo na TV, `Delete` no PC, ou segure o dedo na capa no celular.

## Jogar online

Quem cria a partida roda o jogo e transmite imagem e som; quem entra com o código manda só os botões. Por isso o convidado não precisa do jogo.

Usa o servidor público e gratuito do PeerJS para juntar os dois pelo código. Depois a conexão é direta, e um pode descobrir o endereço IP do outro: compartilhe o código só com quem conhece. Algumas redes de celular bloqueiam a conexão direta.

## Perfis de tela

Em **Perfil de tela** (menu ao lado) ou no menu do jogo. A escolha fica no `localStorage`, chave `playweb.perfil` (`auto`, `antiga`, `nova`, `fire`).

| Perfil | Tamanho | Por cima do jogo | Som |
|---|---|---|---|
| TV Antiga | 4:3 com moldura de tubo | linhas (40%) e vinheta | folga de 128 ms |
| TV Nova | 4:3 na altura inteira | linhas discretas (15%) | 96 ms |
| Fire TV | 4:3 com margem de 0 a 8% | nada | 160 ms |

- **Auto** escolhe pelo aparelho: Fire TV, tela 4K ou TV de navegador recente, e o resto.
- O jogo é desenhado no tamanho original (320x240, 512x240, 640x480...) e a placa de vídeo amplia com `image-rendering: pixelated`. O filtro é só CSS.
- **Nitidez** 1x, 1,5x e 2x (TV Nova) muda o tamanho da imagem ampliada, não o 3D do jogo.
- **Clock do PS1: automático** reduz o processador emulado quando o aparelho não acompanha. Se um jogo ficar arrastado, escolha *original*.
- **Modo do jogo: compatível** (menu do jogo) é para jogo que trava: clock quase original, sem pular quadros e com a OpenBIOS, ou a BIOS do seu console, no lugar da HLE. Já vem ligado no Tekken 3.
- O disco não vai para a memória: o emulador lê pedaços de 256 KB direto do armazenamento. O `.7z` só é aberto uma vez, ao adicionar.

## Qual TV serve

- **Roda sozinha:** navegador com WebAssembly SIMD (Chrome 91 ou mais novo), como TVs Samsung e LG de 2023 em diante e Fire TV ou Android TV atualizados. Se ficar lento, escolha o perfil **Fire TV**.
- **TV mais antiga:** abra o jogo no PC ou celular, escolha **Convidar amigo**, marque **A outra tela joga como: Jogador 1** e entre na TV com o código. A TV precisa ter WebRTC.

## Saves e BIOS

- O **Memory Card** é gravado sozinho, por jogo. Renomear o arquivo do jogo cria um cartão novo.
- Há 4 **espaços de progresso** por jogo, separados por modo de BIOS.
- **BIOS:** OpenBIOS (padrão, código aberto), HLE (simulada; alguns jogos não leem o controle nela) ou a do seu console, que fica só no seu aparelho.
- Tudo fica no navegador. Limpar os dados do site apaga jogos e saves.

**Não coloque jogos nem BIOS comerciais neste repositório:** ele é público.

## Testar no PC

```bash
python -m http.server 8080 --bind 127.0.0.1
```

## Licenças

PLAYWEB 32: GNU GPL-3.0 (`LICENSE`), sem garantia.

- [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) 4.2.3 e [RetroArch](https://github.com/EmulatorJS/RetroArch): GPL-3.0
- [PCSX-ReARMed](https://github.com/EmulatorJS/pcsx_rearmed): GPL-2.0 (`data/cores/LICENSE-pcsx_rearmed.txt`)
- [OpenBIOS](https://github.com/pcsx-redux/nugget): MIT, compilada do commit `8c5f24f` com `make BOOT_MODE=fast OPENBIOS_SHELL=shell ROM_REGION=A`
- [7z-wasm](https://github.com/use-strict/7z-wasm) 1.2.0: LGPL com restrição do unRAR (`lib/LICENSE-7z-wasm.txt`)
- [PeerJS](https://github.com/peers/peerjs) e qrcode-generator: MIT. SDL GameControllerDB: zlib
- Capas, ano, gênero e número de jogadores: [libretro](https://github.com/libretro/libretro-database)
