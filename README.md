<p align="center"><img src="icons/aero-blur-logo.svg" width="128" alt="Aero Blur icon"></p>

# Aero Blur

**Light, static frosted glass for the GNOME Shell top bar: blurred once, kept in a cache, no timers and no redraw every frame.**

| Top bar with Aero Blur | Close-up of the glass |
| --- | --- |
| ![The top bar with Aero Blur's static frosted glass](store/screenshots/01-top-bar-glass.png) | ![Close-up: the wallpaper line is blurred under the bar](store/screenshots/02-top-bar-closeup.png) |

| Glass settings |
| --- |
| ![Glass settings](store/screenshots/03-preferences.png) |

## Description

Aero Blur puts a frosted glass behind the GNOME Shell top bar: the wallpaper under the bar is blurred, darkened or brightened, tinted and given a fine grain.

The blur is static. The wallpaper is blurred once and the result is kept in a cache; it is only blurred again when the wallpaper, a monitor, the display scale or one of the settings changes. There are no timers and nothing is redrawn every frame, so windows moving behind the bar cost nothing extra.

Settings: blur intensity, brightness, noise, tint color, tint strength and glass opacity. They are global values, and the top bar can also have a style of its own. A button restores every default. App windows and the menus inside apps are never blurred.

---

## Em português

Vidro fosco estático e leve para a barra superior do GNOME Shell. O papel de parede atrás da barra é desfocado **uma vez**, guardado em cache e só é refeito quando muda o papel de parede, um monitor, a escala ou uma configuração. Não há timers nem redesenho a cada quadro.

![A barra superior com o vidro do Aero Blur](docs/screenshots/top-bar.png)

| Preferências | Elementos | Sobre |
| --- | --- | --- |
| ![Preferências](docs/screenshots/preferences.png) | ![Elementos](docs/screenshots/elements.png) | ![Sobre](docs/screenshots/about.png) |

## Recursos

O que já funciona (versão 0.1.0):

- **Blur estático na barra superior**, alinhado com o papel de parede real do monitor principal.
- **Ajustes:** intensidade do desfoque, brilho, ruído (granulado), cor da tonalidade, força da tonalidade e opacidade do vidro.
- **Valores globais** na página Geral e **estilo próprio** opcional para a barra superior (página Elementos).
- **Restaurar o padrão** com um botão (pede confirmação).
- A barra some junto em tela cheia e o vidro sai com um fade na Visão Geral (onde a barra já fica transparente).
- **Vários monitores e escala fracionada:** o vidro é refeito quando os monitores ou a escala mudam.
- Janelas de aplicativos e menus internos dos apps **nunca** recebem blur.
- Preferências em libadwaita, com as abas embaixo, em **português e inglês**.

### Desempenho

- O desfoque usa o `Shell.BlurEffect` do próprio GNOME no modo *ACTOR*: ele desfoca uma cópia do papel de parede e guarda o resultado numa textura. Depois disso, desenhar a barra é só desenhar essa textura.
- Nada lê o que está na tela, então janelas passando atrás da barra não refazem o desfoque.
- O granulado é uma textura feita uma vez na memória e repetida em blocos, sem shader.
- Elemento desligado não cria atores, efeitos nem sinais. `disable()` remove tudo (o teste confere).

### Próximas etapas

1. ~~Estrutura da extensão e blur no painel~~ (esta versão)
2. Cantos arredondados e sombra num popup (configurações rápidas)
3. Demais popups (menus do painel, calendário, notificações, OSD, diálogos, Alt+Tab)
4. Visão Geral, dash, pastas de apps, tela de bloqueio e captura de tela
5. Preferências completas, tradução e revisão de desempenho

## Compatibilidade

- GNOME Shell 51 (Fedora, Wayland, testado)
- Vários monitores e escala fracionada
- Se o **Blur my Shell** estiver ativo ao mesmo tempo, as duas extensões vão desfocar a barra. Desative o blur da barra numa delas.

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

No Wayland, o GNOME Shell só detecta extensões novas depois de sair da sessão e entrar de novo. Depois disso:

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
| `scripts/test-shell.sh` | Testa a extensão num GNOME Shell sem janela (veja abaixo) |
| `scripts/test-prefs.sh` | Abre a janela de preferências nos temas claro e escuro, mexe nos controles e salva uma imagem de cada aba |
| `scripts/check.sh` | Confere cabeçalhos de autoria, APIs proibidas, schema, traduções e o conteúdo do pacote |
| `scripts/screenshots.sh` | Refaz as capturas (`store/screenshots/` em inglês, `docs/screenshots/` em português) |
| `scripts/update-po.sh` | Extrai os textos traduzíveis e atualiza `po/*.po` |
| `scripts/nested.sh` | Abre uma sessão GNOME de teste numa janela (`gnome-shell --devkit`, pacote `mutter-devkit`) |

### Testes

Os testes usam configurações próprias e temporárias, então não mudam as suas.

```sh
./scripts/test-shell.sh
```

Inicia um GNOME Shell sem janela com o pacote do Aero Blur e a extensão de testes (`tests/shell/aero-blur-test@local`), que confere por dentro: o vidro existe logo abaixo da barra, cobre a barra e alinha com o papel de parede; o blur é um `Shell.BlurEffect` no modo ACTOR; cada configuração é aplicada; o estilo próprio da barra sobrepõe o global; uma cor inválida não quebra nada; desligar a barra não deixa atores; o vidro some na Visão Geral e volta depois; `monitors-changed` refaz o vidro uma vez só; e `disable()` não deixa nada para trás, nem depois de cinco ciclos rápidos. Qualquer erro ou aviso vindo dos arquivos do Aero Blur no log também conta como falha. Para testar com dois monitores:

```sh
AERO_TEST_MONITOR2=1280x1024 ./scripts/test-shell.sh
```

Logs da sessão principal:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

### Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `extension.js` | Ponto de entrada: liga e desliga cada componente conforme as configurações e isola os erros de cada um |
| `lib/blurLayer.js` | O vidro estático: cópia desfocada do papel de parede, tonalidade e granulado |
| `lib/noise.js` | A textura do granulado (feita uma vez, compartilhada) |
| `lib/style.js` | Chaves de estilo e a resolução global → por elemento (usado pelo Shell e pelas preferências) |
| `lib/components/panel.js` | O vidro da barra superior |
| `prefs.js`, `prefs/` | Janela de preferências (GTK 4 + libadwaita), uma página por arquivo |
| `prefs.css` | Estilos da janela de preferências |
| `stylesheet.css` | Estilos dentro do Shell |
| `tests/` | Testes automáticos (não entram no pacote) |
| `store/` | Ícone, descrição e capturas para o extensions.gnome.org |

## Limitações conhecidas

- Nesta versão o vidro está só na **barra superior**; os demais elementos chegam nas próximas etapas.
- Ao trocar o papel de parede, o GNOME faz uma transição de cerca de 1 segundo; durante ela o desfoque é refeito a cada quadro e depois volta a ficar parado.
- Na tela de bloqueio a extensão é desligada pelo GNOME (ela ainda não declara o modo `unlock-dialog`); isso muda na etapa 4.

## Créditos / Credits

**Aero Blur** foi criado e é mantido por **ViniB19** — Desenvolvedor Web, autor e mantenedor — [github.com/bispov19](https://github.com/bispov19).
Repositório original: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

Todo o código, o ícone, o logo e os textos são originais. O Aero Blur não copia código do Blur my Shell nem de outras extensões. Quem redistribuir ou modificar o projeto deve manter o aviso `Copyright (C) 2026 ViniB19`, os cabeçalhos dos arquivos, o arquivo [AUTHORS](AUTHORS) e o texto da [licença](LICENSE), como pede a GPL.

**Aero Blur** was created and is maintained by **ViniB19** — Web Developer, author and maintainer — [github.com/bispov19](https://github.com/bispov19).
Original repository: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

All code, the icon, the logo and the texts are original. Aero Blur does not copy code from Blur my Shell or any other extension. Anyone redistributing or modifying the project must keep the `Copyright (C) 2026 ViniB19` notice, the file headers, the [AUTHORS](AUTHORS) file and the [license](LICENSE) text, as the GPL requires.

## Licença / License

[GNU General Public License v3.0 or later](LICENSE) (GPL-3.0-or-later) — Copyright (C) 2026 ViniB19
