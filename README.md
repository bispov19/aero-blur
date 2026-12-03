<p align="center"><img src="icons/aero-blur-logo.svg" width="128" alt="Aero Blur icon"></p>

# Aero Blur

**Frosted glass for GNOME Shell: static and light by default, dynamic and liquid when you want. Rounded corners without leaks in both modes.**

| Popup glass (dynamic + liquid) | Overview on the cached blur |
| --- | --- |
| ![Quick settings in the dynamic mode with liquid glass over an app window](store/screenshots/01-popup-glass.png) | ![The Overview on the cached, blurred wallpaper](store/screenshots/02-overview.png) |

| Per-element settings |
| --- |
| ![Each element with its own switch, mode, corner radius, preset and picture](store/screenshots/03-preferences.png) |

## Description

Aero Blur puts frosted glass on GNOME Shell's own surfaces: the top bar, the dash and docks such as Dash to Dock, Dash to Panel's bars, GNOME's window list, quick settings, the calendar, top bar menus and other Shell menus, notification banners, on-screen displays, the Alt+Tab and workspace switchers, dialogs, the Overview background, app folders, the lock screen and the screenshot tool. App windows and the menus inside apps are never blurred.

By default the glass is static: each monitor's wallpaper is blurred once and kept in a cache, and every element draws its own piece of it. Nothing is redrawn while nothing changes. Any element can switch to the dynamic mode, which blurs whatever is behind it. Both modes cut rounded corners with a soft edge. Styles can be global, presets or per element.

---

## Em português

Vidro fosco para as superfícies do próprio GNOME Shell, com **blur estático em cache** por padrão (leve) e **modo dinâmico** opcional por elemento, **cantos arredondados sem vazamento nos dois modos**, **liquid glass**, pixelização, ruído, sombra e presets. Código próprio, escrito a partir da documentação do GNOME, GJS, Mutter e Clutter.

| Estático | Dinâmico | Liquid glass |
| --- | --- | --- |
| ![Configurações rápidas no modo estático](docs/screenshots/quick-settings-static.png) | ![Configurações rápidas no modo dinâmico, com a janela desfocada atrás](docs/screenshots/quick-settings-dynamic.png) | ![Configurações rápidas com liquid glass](docs/screenshots/quick-settings-liquid.png) |

| Calendário | Diálogo | Tela de bloqueio |
| --- | --- | --- |
| ![Calendário com vidro](docs/screenshots/calendar.png) | ![Diálogo com vidro e sombra](docs/screenshots/dialog.png) | ![Tela de bloqueio com o vidro do Aero Blur](docs/screenshots/lockscreen.png) |

| Preferências | Elementos | Presets | Sobre |
| --- | --- | --- | --- |
| ![Página Geral](docs/screenshots/preferences.png) | ![Página Elementos](docs/screenshots/elements.png) | ![Página Presets](docs/screenshots/presets.png) | ![Página Sobre](docs/screenshots/about.png) |

## Recursos

**Onde o vidro aparece** (cada um com liga/desliga próprio)
- **Barras e docks:** barra superior (e as barras do Dash to Panel), dash da Visão geral e docks como o Dash to Dock, lista de janelas do GNOME.
- **Popups:** configurações rápidas, calendário, menus da barra superior, outros menus do Shell (botão direito no dash, na área de trabalho…), avisos de notificação, indicadores na tela (volume, brilho), alternadores Alt+Tab, alternador de áreas de trabalho e diálogos do Shell.
- **Telas:** fundo da Visão geral, pastas de apps, tela de bloqueio e ferramenta de captura de tela.
- **Nunca** em janelas de aplicativos nem nos menus internos dos apps.

**Modos**
- **Estático (padrão):** o papel de parede de cada monitor é desfocado **uma vez** e guardado em cache, e cada elemento desenha o seu pedaço. Só é refeito quando mudam o papel de parede, um monitor, a escala ou uma configuração. Dez elementos com o mesmo estilo custam um desfoque só.
- **Dinâmico (opcional, por elemento):** desfoca o que está atrás, inclusive janelas. Só roda quando o Shell redesenha aquele elemento; com a tela parada, não custa nada. Usa mais CPU e GPU enquanto o que está atrás se mexe (veja a tabela).

**Aparência**
- Cantos arredondados com borda suavizada nos **dois modos**, com **raio por elemento** (referência: 50 nas configurações rápidas e no calendário).
- Intensidade do desfoque, brilho, cor e força da tonalidade, ruído, opacidade do vidro e **pixelização**.
- **Liquid glass** (desligado por padrão): refração nas bordas e brilho especular, com intensidade ajustável.
- **Borda** fina e clara opcional, com cor e transparência.
- **Sombra** grande e suave (softness 200, spread 20, offset y 20, preta) nos elementos flutuantes, toda ajustável.
- **Imagem própria** como fundo de cada popup (no lugar do papel de parede).

**Configurações**
- Valores globais, **presets** (criar a partir dos valores globais, renomear, editar, duplicar e apagar) e **estilo próprio** por elemento.
- Botão para **restaurar o padrão**.
- Janela em libadwaita, com as abas embaixo, em **português e inglês**.

## Desempenho

Medido com `scripts/perf.sh` num GNOME Shell 51 de teste na GPU desta máquina (Intel Iris Xe, i915), com as configurações rápidas abertas sobre uma janela. CPU = tempo do processo `gnome-shell`; GPU = tempo do motor de renderização informado pelo driver (`/proc/self/fdinfo`). Média de 8 s por linha.

| Configuração | Tela parada: CPU | Tela parada: GPU | Janela animada atrás: CPU | Janela animada atrás: GPU |
| --- | --- | --- | --- | --- |
| Aero Blur desligado | 0,5 % | 0,0 % | 6,4 % | 3,7 % |
| Estático (padrão) | 1,0 % | 0,0 % | 6,9 % | 3,9 % |
| Estático + liquid glass | 0,5 % | 0,0 % | 6,5 % | 3,9 % |
| Estático + pixelização | 0,5 % | 0,0 % | 6,5 % | 3,9 % |
| Dinâmico | 0,4 % | 0,0 % | 15,4 % | 8,2 % |
| Dinâmico + liquid glass | 0,5 % | 0,0 % | 17,0 % | 7,2 % |

- **Tela parada:** nada é redesenhado, em nenhum modo (GPU 0,0 %; a CPU fica no ruído de medição).
- **Estático:** praticamente igual a desligado, mesmo com algo animando atrás.
- **Dinâmico:** custa mais só enquanto o que está atrás muda a cada quadro (é por isso que é opcional e vem com aviso).

## Compatibilidade

- GNOME Shell 51 (Fedora 45, Wayland), testado.
- Um ou dois monitores; escala fracionária (os tamanhos seguem a escala de cada tela).
- **Dash to Dock** e **Dash to Panel**: o vidro vai na doca e nas barras deles; testado com Dash to Dock 111 e Dash to Panel 74.
- **Blur my Shell**: testado com ele desativado. Com os dois ativos ao mesmo tempo, os mesmos elementos ficariam com dois desfoques.

## Instalação (a partir do código-fonte)

Dependências no Fedora:

```sh
sudo dnf install git glib2 gettext unzip
```

Clonar e instalar:

```sh
git clone https://github.com/bispov19/aero-blur.git ~/Projetos/aero-blur
cd ~/Projetos/aero-blur
./scripts/install.sh
```

No Wayland, o GNOME Shell só carrega uma extensão nova (ou uma atualização) depois de sair da sessão e entrar de novo. Depois disso:

```sh
gnome-extensions enable aero-blur@bispov19
```

Para abrir as preferências:

```sh
gnome-extensions prefs aero-blur@bispov19
```

## Desenvolvimento

| Script | O que faz |
| --- | --- |
| `scripts/install.sh` | Empacota e instala a extensão para o seu usuário |
| `scripts/pack.sh` | Gera `dist/aero-blur@bispov19.shell-extension.zip` só com os arquivos da extensão |
| `scripts/test-shell.sh` | Testa tudo num GNOME Shell sem janela (veja abaixo) |
| `scripts/test-prefs.sh` | Abre a janela de preferências nos temas claro e escuro, mexe nos controles e salva uma imagem de cada aba |
| `scripts/perf.sh` | Mede CPU e GPU com cada recurso ligado e desligado |
| `scripts/check.sh` | Confere cabeçalhos de autoria, APIs proibidas, schema, traduções e o conteúdo do pacote |
| `scripts/screenshots.sh` | Refaz as capturas (`store/screenshots/` em inglês, `docs/screenshots/` em português) |
| `scripts/update-po.sh` | Extrai os textos traduzíveis e atualiza `po/*.po` |
| `scripts/nested.sh` | Abre uma sessão GNOME de teste numa janela (`gnome-shell --devkit`, pacote `mutter-devkit`) |

### Testes

Os testes usam configurações próprias e temporárias, então não mudam as suas.

```sh
./scripts/test-shell.sh
```

Inicia um GNOME Shell sem janela, na GPU da máquina, com o pacote do Aero Blur, uma janela de teste colorida e a extensão de testes (`tests/shell/aero-blur-test@local`). Ela confere por dentro cada elemento (barra, dash, Visão geral, configurações rápidas, calendário, menus, notificações, OSD, Alt+Tab, áreas de trabalho, diálogos, captura de tela, pastas, lista de janelas e tela de bloqueio), os dois modos, o liquid glass e a pixelização, raio, presets e estilo próprio, valores inválidos, `monitors-changed`, e que `disable()` não deixa efeitos, atores, estilos nem desenho fora da tela trocado para trás, nem depois de cinco ciclos rápidos. Qualquer erro ou aviso vindo dos arquivos do Aero Blur no log também conta como falha.

```sh
AERO_TEST_MONITOR2=1280x1024 ./scripts/test-shell.sh
```

Com dois monitores. Para a compatibilidade com Dash to Dock e Dash to Panel, baixe os dois do extensions.gnome.org em pastas quaisquer e rode:

```sh
AERO_TEST_SCENARIO=compat AERO_TEST_EXTRA_DIRS="/pasta/dash-to-dock /pasta/dash-to-panel" ./scripts/test-shell.sh
```

Eles só são carregados dentro do Shell de teste; nada é instalado no seu usuário.

Logs da sessão principal:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

### Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `extension.js` | Ponto de entrada: liga e desliga cada elemento conforme as configurações e isola os erros de cada um |
| `lib/render/glassEffect.js` | O vidro: um `Clutter.Effect` que desenha sombra e vidro antes do próprio widget (estático e dinâmico) |
| `lib/render/shaders.js` | Os shaders: vidro (cantos, tonalidade, ruído, pixelização, liquid glass, borda), sombra e o blur dinâmico |
| `lib/render/backdrops.js` | O cache do papel de parede desfocado (um por monitor e intensidade) e as imagens próprias |
| `lib/glassHost.js` | Põe e tira o vidro de um widget, devolvendo o estilo e o desenho fora da tela originais |
| `lib/hooks.js` | Chamadas depois de métodos do Shell (popups que nascem ou abrem na hora), desfeitas no `disable()` |
| `lib/elements/` | Um arquivo por grupo: `bars.js` (barra, dash, docks, lista de janelas), `popups.js` e `screens.js` |
| `lib/style.js` | Chaves de estilo, elementos, presets e a resolução global → preset → estilo próprio |
| `prefs.js`, `prefs/` | Janela de preferências (GTK 4 + libadwaita), uma página por arquivo |
| `tests/` | Testes automáticos e de desempenho (não entram no pacote) |
| `store/` | Ícone, descrição e capturas para o extensions.gnome.org |

## Limitações conhecidas

- **Captura de uma área ou janela com vidro dinâmico:** a ferramenta de captura do GNOME fotografa a tela inteira e depois recorta, e aí o vidro dinâmico sai certo. Programas que pedem ao Shell só um pedaço da tela recebem esse pedaço com o vidro estático.
- **Durante a animação de abrir alguns popups** (ou quando um efeito do próprio Shell desenha o popup fora da tela, como o escurecimento das configurações rápidas com um submenu aberto), o vidro dinâmico mostra o estático por esses quadros.
- **Ao trocar o papel de parede**, o GNOME faz uma transição de cerca de 1 segundo; durante ela o cache é refeito a cada quadro e depois para.
- **Tela de bloqueio e Visão geral** só têm o modo estático: atrás delas não há nada além do papel de parede.
- A extensão usa detalhes internos do GNOME 51 (como `_bannerBin`, `_switcherList`, `_viewBox` e `_dialog`). Se uma versão futura mudar algum, só aquele elemento deixa de receber vidro (aviso no log); os outros continuam.

## Créditos / Credits

**Aero Blur** foi criado e é mantido por **ViniB19** — Desenvolvedor Web, autor e mantenedor — [github.com/bispov19](https://github.com/bispov19).
Repositório original: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

Todo o código, os shaders, o ícone, o logo e os textos são originais. O Aero Blur não copia, traduz nem adapta código, shaders, ícones, textos ou layout do Blur my Shell nem de outras extensões. Quem redistribuir ou modificar o projeto deve manter o aviso `Copyright (C) 2026 ViniB19`, os cabeçalhos dos arquivos, o arquivo [AUTHORS](AUTHORS) e o texto da [licença](LICENSE), como pede a GPL.

**Aero Blur** was created and is maintained by **ViniB19** — Web Developer, author and maintainer — [github.com/bispov19](https://github.com/bispov19).
Original repository: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

All code, shaders, the icon, the logo and the texts are original. Aero Blur does not copy, translate or adapt code, shaders, icons, texts or layout from Blur my Shell or any other extension. Anyone redistributing or modifying the project must keep the `Copyright (C) 2026 ViniB19` notice, the file headers, the [AUTHORS](AUTHORS) file and the [license](LICENSE) text, as the GPL requires.

## Licença / License

[GNU General Public License v3.0 or later](LICENSE) (GPL-3.0-or-later) — Copyright (C) 2026 ViniB19
