# PLAYWEB 32

Player web de PlayStation 1 com visual de console, baseado no EmulatorJS 4.2.3 e no core PCSX-ReARMed. Funciona sem BIOS, no computador, no celular e em navegador de TV.

## Publicar no GitHub Pages

1. Crie um repositório e envie **o conteúdo** desta pasta, com o `index.html` na raiz e as subpastas junto.
2. Em **Settings > Pages**, escolha **Deploy from a branch**, a branch `main` e a pasta `/ (root)`.
3. Espere cerca de um minuto e abra `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/`.

**Não envie jogos nem a sua BIOS** (`SCPH1001.BIN` e parecidas). Um site do GitHub Pages é público e qualquer pessoa baixa o que estiver lá. Se veio da versão anterior, comece de uma pasta limpa: ela podia ter a BIOS em `bios/`.

Confira se foram enviados: `index.html`, `style.css`, `app.js`, `boot-screen.js`, `sala.js`, `LICENSE`, `.nojekyll` e as pastas `assets/`, `bios/`, `data/` e `lib/`. Se a página aparecer sem estilo, faltou o `style.css`.

## Testar no computador

```bash
python -m http.server 8080 --bind 127.0.0.1
```

Abra <http://localhost:8080>. Abrir o `index.html` com dois cliques não funciona: o navegador bloqueia o emulador.

## Pasta `data/`

Já vem incluída, reduzida ao PS1, e fica ao lado do `index.html`:

```text
data/
├── loader.js, version.json, emulator.min.js, emulator.min.css
├── localization/pt-BR.json
├── compression/
└── cores/
    ├── pcsx_rearmed-wasm.data
    ├── pcsx_rearmed-legacy-wasm.data    # navegadores sem WebGL 2
    └── reports/pcsx_rearmed.json
```

Para usar outra pasta, mude `pastaData` no topo do `app.js`. O player contorna falhas específicas da versão **4.2.3**; se trocar de versão, teste os saves antes.

## BIOS

| Modo | O que é |
|---|---|
| **HLE** (padrão) | Embutida no emulador, sem arquivo |
| **OpenBIOS** | Código aberto (MIT), já incluída. Tente quando um jogo falhar no HLE |
| **BIOS local** | O arquivo do seu console, guardado só no seu navegador |

- O **Memory Card é o mesmo** nos três modos.
- Os **save states são separados** por modo, porque guardam a memória do sistema e só voltam certo com a mesma BIOS.
- Com BIOS local, aparece a abertura dela no lugar da nossa. Para ver as duas, use `aberturaComBiosLocal: true`.
- Se a OpenBIOS não carregar, o player usa o HLE.

## Jogos

`.chd`, `.pbp` e `.iso` são um arquivo só. Para `.cue`, selecione junto **todos** os `.bin`. Para jogos de vários discos, selecione todos de uma vez; a troca fica em **Mais > Disco**. O jogo é carregado inteiro na memória (um CD tem até cerca de 700 MB): prefira `.chd`, ainda mais no celular e na TV.

## Controles

| PS1 | Teclado | Controle (layout Xbox) |
|---|---|---|
| Direcional | Setas | Direcional |
| Cruz / Círculo | X / C | A / B |
| Quadrado / Triângulo | Z / S | X / Y |
| L1 / R1 | Q / E | LB / RB |
| L2 / R2 | 1 / 3 | LT / RT |
| Start / Select | Enter / Shift | Start / Back |
| Analógicos | TFGH / IJKL | Analógicos |

- **F2** salva o estado, **F4** carrega, **F8** liga ou desliga o filtro.
- **Voltar**, ou **Select + Start por 1 segundo**, pausa e leva aos botões. De novo, volta ao jogo.
- Nos menus, o direcional move o foco, A escolhe e B volta.
- No celular, o controle na tela aparece no primeiro toque durante o jogo.

## Sala online

Quem cria a sala roda o jogo e transmite imagem e som. Quem entra com o código controla o jogador 2 e não precisa do disco.

- A apresentação entre os dois usa o servidor público do PeerJS, gratuito e sem garantia. Para usar o seu, preencha `sala.servidor` no `app.js`.
- Depois disso, a conexão é direta entre os navegadores, e **um pode descobrir o endereço IP do outro**. Compartilhe o código só com quem conhece.
- Algumas redes móveis bloqueiam a conexão direta.
- Trocar de jogo encerra a sala.

## Filtro CRT

Substitua `assets/overlays/crt-ps1-overlay.png` pelo seu PNG 4:3, ou teste um na hora em **Mais > Testar um PNG meu**.

## Onde ficam os dados

Tudo fica no navegador de cada pessoa, separado por perfil: Memory Card e save states no IndexedDB, conquistas e preferências no localStorage. O Memory Card é gravado a cada 15 segundos e ao sair, e usa o nome do arquivo do jogo: **renomear o arquivo cria um cartão novo**. Limpar os dados do site apaga tudo, e cada endereço (localhost, GitHub Pages) tem os próprios dados.

## Multithread

Desligado, porque o PS1 não precisa e o GitHub Pages não envia os cabeçalhos COOP/COEP. Assim não é necessário um `coi-serviceworker.js`.

## Licenças

Distribuído sob a **GNU GPL-3.0** (`LICENSE`), sem garantia.

- [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) (tag `v4.2.3`) e [RetroArch](https://github.com/EmulatorJS/RetroArch): GPL-3.0
- [PCSX-ReARMed](https://github.com/EmulatorJS/pcsx_rearmed): GPL-2.0 (`data/cores/LICENSE-pcsx_rearmed.txt`)
- [OpenBIOS](https://github.com/pcsx-redux/nugget): MIT (`bios/LICENSE-openbios.txt`). Compilada do commit `8c5f24f` com `make BOOT_MODE=fast OPENBIOS_SHELL=shell ROM_REGION=A`
- [PeerJS](https://github.com/peers/peerjs) 1.5.5: MIT (`lib/LICENSE-peerjs.txt`)

Nenhum jogo ou BIOS comercial acompanha o projeto.
