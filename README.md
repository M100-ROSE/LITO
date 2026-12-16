# LITO — drone controlado por gestos com as duas mãos ✋✋🛩️

> **Homenagem a Lito Sousa**, do canal [**Aviões e Músicas**](https://www.youtube.com/@AvioesEMusicas) — que há anos ensina tanta gente a olhar para cima e entender o que voa.

**LITO** é um drone de brinquedo pilotado com **as duas mãos**, usando a webcam e visão computacional (MediaPipe Hands). Cada combinação de gestos vira um comando de voo. O voo acontece em uma cena 3D simulada em Canvas 2D, com HUD de telemetria, bateria, som sintetizado dos motores e modos alternativos para **mouse** e **teclado** — assim todo mundo consegue voar, mesmo sem câmera.

Tudo roda 100% no navegador: **nenhuma imagem sai do seu computador**.

![Print do LITO: cena de voo com o drone, telemetria e o painel da câmera com o guia de gestos](prints/lito.png)

🔗 **Demo no navegador (sem instalar nada): https://m-1000.onrender.com/demo-lito/** — ative a câmera, levante as duas mãos e veja o gesto virar comando; a página mostra a latência e o fps medidos no seu aparelho.

---

## 🖐️ Gestos (duas mãos)

| Mão esquerda | Mão direita | Comando |
| --- | --- | --- |
| Aberta ✋ | Aberta ✋ | **Frente** ▲ |
| Fechada ✊ | Fechada ✊ | **Trás** ▼ |
| Aberta ✋ | Fechada ✊ | **Esquerda** ◀ |
| Fechada ✊ | Aberta ✋ | **Direita** ▶ |
| Indicador + polegar dobrados (3 dedos em pé) | Idem, **mais alto** que a direita | **Sobe** ↑ |
| Indicador + polegar dobrados (3 dedos em pé) | Idem, **mais baixo** que a direita | **Desce** ↓ |

**Velocidades**
- **Frente/trás e lados**: quanto mais **alto** as mãos estiverem na tela, mais rápido o drone vai (mãos na base da imagem = lento).
- **Subida/descida**: quanto **maior a distância** entre as duas mãos, mais rápido sobe ou desce.

**Regras de segurança**
- Sem um gesto válido, ou com apenas uma mão na câmera, o drone **paira** no lugar.
- Se as duas mãos saírem de vista por mais de ~1,2 s, o drone **pousa sozinho**.
- A bateria, quando acaba, também força o pouso.

---

## ✨ Funcionalidades

- 🤲 **Duas mãos rastreadas** de uma vez (21 pontos por mão, MediaPipe HandLandmarker).
- 🧠 **Classificação de gestos** (aberta / fechada / indicador dobrado) e combinação em comandos.
- 🎥 **Overlay ao vivo** na câmera: esqueletos coloridos (laranja = esquerda, ciano = direita), etiqueta do gesto de cada mão, linha de distância e o comando atual com a intensidade.
- 🚁 **Drone desenhado em vetor** com hélices girando, LEDs, banking, sombra no chão e o nome LITO no corpo.
- 🌄 **Cena de voo procedural**: céu com pôr do sol, montanhas, grade em perspectiva, pista de pouso, faróis e nuvens.
- 📊 **Telemetria**: altitude, velocidade horizontal, velocidade vertical, bateria e estado (EM SOLO, DECOLANDO, PAIRANDO…).
- 🎛️ **Barra de comando vertical** (sobe/desce/paira) e **badge de comando** na cena.
- 🔊 **Som do motor** por WebAudio (sem arquivos de áudio), com botão para ligar/desligar.
- 🖱️ **Modo mouse** (automático se a câmera falhar) e **teclado** sempre disponível.
- 🔗 **Drone real por Bluetooth (BLE)**: conecta ao ESP32, envia `roll,pitch,vertical` a ~25 Hz, arma/desarma os motores e mostra o estado do firmware.
- 🧱 **Anti-colisão (6 direções)**: o firmware lê 6 sensores de distância e **bloqueia o movimento** para qualquer lado com parede a menos de **10 cm**; o app mostra o aviso ⚠ com a direção.
- 🎚️ **Sensibilidade dos gestos ajustável** (0,4×–1,8×, salva no navegador) para voos mais suaves ou mais espertos.
- 📼 **Gravador de voo**: registra altitude, velocidade e bateria a cada 200 ms, desenha o **gráfico de telemetria** ao vivo (altitude × velocidade), mostra duração/alt. máx./vel. máx./distância percorrida e **exporta o voo em CSV**.
- 📱 Layout **responsivo**, com suporte a toque no palco.
- 🏆 **Modo Missão (treino guiado)**: 5 anéis para passar em ordem, com cronômetro, HUD de progresso e melhor tempo por dificuldade salvo no navegador (veja a seção abaixo).

---

## 🏆 Novidades — Modo Missão (treino guiado)

O **Modo Missão** é um treino guiado dentro da própria cena de voo: 5 anéis numerados (portais) surgem no espaço e você precisa passar por eles **na ordem**. O anel atual é o portal laranja pulsando; os próximos aparecem em ciano e os concluídos ficam verdes. Um feixe até o chão, uma seta na borda da tela (quando o alvo está fora do enquadramento ou atrás de você) e a **seta do HUD** (com direção e distância em metros) ajudam a encontrar o caminho.

**Como jogar**

1. No card **Modo missão** (painel lateral), escolha a dificuldade e clique em **Iniciar missão**.
2. **Decole** (gestos, mouse ou teclado — a missão usa só a posição do drone simulado, vale igual nos três modos): o cronômetro começa no primeiro momento no ar e pausa junto com a simulação (ex.: aba em segundo plano).
3. Passe pelo **anel atual** — só ele conta; chegar perto do próximo não adianta. A cada anel, toast + barra de progresso no HUD da cena.
4. Ao passar pelo 5º anel, aparece o banner com o **tempo total** e o **melhor tempo** da dificuldade (com selo de novo recorde quando for o caso).
5. **Reiniciar missão** gera um novo percurso na mesma dificuldade; **Desistir** encerra. O botão **Reiniciar voo** também recomeça a missão.

| Dificuldade | Anéis | Onde ficam | Raio de passagem |
| --- | --- | --- | --- |
| **Fácil** | 5 | Perto da pista, altitudes médias | Grande (18 un.) |
| **Médio** | 5 | Mais espalhados e mais longe | Médio (14 un.) |
| **Difícil** | 5 | Por todo o espaço de voo | Pequeno (10,5 un.) |

O percurso é **determinístico por dificuldade + seed** (código puro em `js/missao.js`, sem DOM), e o melhor tempo de cada dificuldade fica salvo no `localStorage` (chave `lito-missao-melhores-v1`) — a leitura é segura mesmo se o dado estiver corrompido ou o armazenamento indisponível.

**Testes** (Node, sem dependências):

```powershell
node --test
# valida só a lógica da missão (js/missao.js) em tests/missao.test.mjs
```

---

## 🎮 Controles alternativos

| Entrada | Ação |
| --- | --- |
| Mouse — eixo X | Esquerda / direita |
| Mouse — eixo Y | Sobe / desce (centro = paira) |
| Mouse — botão esquerdo | Frente |
| Mouse — botão direito | Trás |
| `W` `A` `S` `D` ou setas | Frente / esquerda / trás / direita |
| `Espaço` (segurar) | Sobe |
| `Shift` (segurar) | Desce |
| `R` | Reinicia o voo |

O vídeo é **espelhado** (como um espelho), então a mão que aparece à esquerda na tela é a sua mão esquerda.

---

## 🚀 Como rodar

O projeto é estático (HTML + CSS + JS puro), sem build.

### Opção 1 — servidor local (recomendado para usar a câmera)

```powershell
# dentro da pasta LITO
python -m http.server 8080
# ou
npx serve .
```

Depois abra **http://localhost:8080**.

### Opção 2 — abrir o `index.html` direto

Funciona para o modo mouse/teclado. Para a **câmera**, alguns navegadores bloqueiam `getUserMedia` em `file://` — se for o caso, use a opção 1.

> Requisitos: navegador moderno (Chrome, Edge, Firefox ou Safari recentes) e internet para carregar o MediaPipe via CDN (`jsdelivr` + modelo do Google Storage). Se a CDN falhar, o app cai automaticamente no modo mouse.

---

## 🗂️ Estrutura

```
LITO/
├── index.html          # página: palco de voo, HUD, painel da câmera, guia de gestos
├── css/style.css       # tema escuro (laranja/ciano), HUD e responsividade
├── js/hands.js         # MediaPipe (2 mãos), classificação de gestos e overlay
├── js/drone.js         # física do voo, câmera perseguidora e cena em Canvas 2D
├── js/audio.js         # som do motor sintetizado (WebAudio)
├── js/missao.js        # Modo Missão: alvos determinísticos, cronômetro, melhor tempo (lógica pura)
├── js/main.js          # integração câmera/mouse/teclado, HUD e loop principal
├── tests/
│   └── missao.test.mjs # testes Node (node --test) da lógica da missão
├── firmware/
│   ├── README.md       # pinagem, protocolo BLE, testes e avisos de segurança
│   └── LITO_ESP32/
│       └── LITO_ESP32.ino   # firmware ESP32 (BLE → 4 motores)
├── README.md
└── COMO-USAR.md
```

---

## 🛰️ Firmware ESP32 (drone real)

O app calcula `roll`, `pitch` e `vertical` (−1…+1). O firmware em `firmware/LITO_ESP32/LITO_ESP32.ino` recebe esses valores por **Bluetooth LE** e faz a mixagem para **4 motores** (ESCs 50 Hz 1000–2000 µs ou motores brushed com MOSFET).

- Nome BLE: `LITO-DRONE` · serviço `6c69746f-0001-…` · RX write `…-0002-…` · TX notify `…-0003-…`.
- Comandos: `ARM`, `DISARM`, `STOP` e `"<roll>,<pitch>,<vertical>"` (ex.: `0.35,0,-0.2`).
- **Sensores de distância:** 6× HC-SR04 (frente, trás, esquerda, direita, cima, baixo). Parede a menos de **10 cm** → o comando naquela direção é zerado (o drone para e espera outro comando); histerese de 3 cm. O status TX manda `A<armado>F<failsafe>N=<direções>` (ex.: `A1F0N=F`).
- Segurança: failsafe em 400 ms (corta motores), desarme automático em 1,5 s sem pacotes, desarme ao desconectar, trava de acelerador no armamento.
- **Padrão de bancada:** `MOTOR_TEST_MODE 1` limita a saída a 30%. Teste **sem hélices**.
- ⚠️ Sem PID/IMU o quadricóptero não se estabiliza. Para voo real, use um flight controller e os canais RC PWM (instruções no fim do `.ino`).

Pinagem, protocolo completo, teste pelo Monitor Serial e um exemplo de Web Bluetooth estão em [`firmware/README.md`](firmware/README.md).

O próprio app já tem o botão **“Conectar ao drone real”**: ele pareia com o `LITO-DRONE`, envia os comandos continuamente e permite **armar/desarmar** os motores. Ao perder as mãos da câmera (pouso automático) ou trocar de aba, o app envia `DISARM` por segurança.

---

## 🧠 Como funciona (resumo)

1. **`hands.js`** carrega o `HandLandmarker` com `numHands: 2` e devolve os 21 pontos de cada mão por quadro.
2. Cada mão é classificada pela extensão dos dedos (ponta do dedo mais longe do punho que a articulação média):
   - **aberta** — indicador e mais 2+ dedos estendidos;
   - **fechada** — nenhum dedo estendido;
   - **dobrada** — indicador recolhido e médio/anelar/mindinho estendidos.
3. As mãos são ordenadas pela posição na imagem espelhada (esquerda/direita) e a combinação define o comando:
   - duas abertas → frente · duas fechadas → trás;
   - esquerda aberta + direita fechada → esquerda · o inverso → direita;
   - duas dobradas → sobe/desce comparando a altura das mãos, com potência pela distância.
4. **`main.js`** suaviza os sinais, aplica pouso automático quando as mãos somem e alimenta a simulação.
5. **`drone.js`** converte `roll`, `pitch` e comando vertical em velocidades, atualiza a bateria, a câmera perseguidora e projeta a cena em perspectiva pinhole no Canvas 2D.
6. **`audio.js`** gera o zumbido dos motores com dois osciladores que acompanham o acelerador visual (derivado da subida/descida).
7. **`missao.js`** (Modo Missão) gera os 5 alvos por dificuldade+seed e detecta a passagem do drone pelo anel atual; o `main.js` alimenta a missão com a posição simulada a cada quadro e desenha o progresso no HUD, enquanto o `drone.js` projeta os anéis na cena.

---

## 🎁 Homenagem

Este projeto existe por causa do **Lito Sousa**. Quem acompanha o *Aviões e Músicas* sabe: avião é música para os olhos, e o Lito tem o dom de explicar aviação de um jeito que aproxima todo mundo. O drone **LITO** é uma forma carinhosa de dizer: obrigado por nos ensinar a olhar para cima. 🧡✈️

---

Feito com carinho por **Kaike Guerlinguer**.
