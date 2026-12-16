# COMO USAR — LITO

Guia rápido para decolar em menos de um minuto.

## 1. Abra o projeto

**Recomendado (câmera funciona sempre):**

```powershell
cd "C:\Users\kaike\Desktop\LITO"
python -m http.server 8080
```

Abra o navegador em **http://localhost:8080**.

> Não tem Python? Use `npx serve .` ou a extensão *Live Server* do VS Code.
> Abrir o `index.html` com dois cliques funciona para o modo mouse/teclado; a câmera pode ser bloqueada em `file://`.

## 2. Escolha o modo de controle

- **Ativar câmera** → autorize a webcam e **mostre as duas mãos** para a câmera.
  - Se o modelo do MediaPipe não carregar (sem internet) ou a câmera falhar, o app entra sozinho no **modo mouse**.
- **Pilotar no mouse** → cursor sobre a cena.
- **Teclado** → funciona em qualquer modo.

## 3. Gestos (as duas mãos juntas)

| Mão esquerda | Mão direita | O drone vai |
| --- | --- | --- |
| ✋ Aberta | ✋ Aberta | **Para frente** |
| ✊ Fechada | ✊ Fechada | **Para trás** |
| ✋ Aberta | ✊ Fechada | **Para a esquerda** |
| ✊ Fechada | ✋ Aberta | **Para a direita** |
| 🤏 Indicador + polegar dobrados, **acima** da direita | 🤏 Indicador + polegar dobrados | **Para cima** |
| 🤏 Indicador + polegar dobrados, **abaixo** da direita | 🤏 Indicador + polegar dobrados | **Para baixo** |

> “Indicador e polegar dobrados” = mão com o indicador recolhido e os outros três dedos levantados (médio, anelar e mindinho).

### Velocidade

- **Frente, trás, esquerda e direita**: quanto **mais alto** as mãos estiverem na tela, mais rápido. Mãos na parte de baixo = devagar.
- **Subida e descida**: quanto **maior a distância vertical** entre as mãos, mais rápido sobe/desce. Quase na mesma altura = paira.

### Segurança

- Um gesto que não forma combinação válida, ou só uma mão visível → o drone **paira**.
- As duas mãos somem por mais de ~1,2 s → **pousa sozinho**.
- Bateria em 0% → pousa sozinho.

## 4. Teclado e mouse

| Tecla / mouse | Ação |
| --- | --- |
| `W` `A` `S` `D` ou setas | Frente / esquerda / trás / direita |
| `Espaço` (segurar) | Subir |
| `Shift` (segurar) | Descer |
| `R` | Reiniciar voo |
| Mouse eixo X | Esquerda / direita |
| Mouse eixo Y | Subir / descer (centro = paira) |
| Botão esquerdo | Frente |
| Botão direito | Trás |

## 5. HUD

- **Altitude** em metros (escala: 10 unidades da simulação = 1 m).
- **Vel. horizontal** em km/h e **vel. vertical** em m/s.
- **Bateria**: abaixo de 20% o drone avisa e depois pousa sozinho.
- **Barra “Subida”** à direita: marca do meio = pairando; acima = subindo; abaixo = descendo.
- **Badge de comando** no canto inferior esquerdo: mostra o comando atual e a intensidade (ex.: `▲ FRENTE · 74%`).
- **Chip de estado** no rodapé da cena: `EM SOLO`, `DECOLANDO`, `PAIRANDO`, `DESCIDA`, `BATERIA ESGOTADA`.

## 6. Dicas de voo

1. Fique a uns 60–80 cm da câmera, com as **duas mãos inteiras** no quadro e boa iluminação.
2. Gesto de subir: indicador e polegar dobrados nas duas mãos; levante a **esquerda** acima da direita e abra a distância para subir mais rápido.
3. Para pousar, use o gesto de descer (esquerda abaixo da direita) ou simplesmente tire as mãos do quadro.
4. Se o drone for para o lado “errado”, confira se a **sua mão esquerda** está aparecendo à esquerda na tela (a imagem é espelhada).
5. Use **Reiniciar voo** para recarregar a bateria e voltar ao ponto de decolagem.

## 6.1. Modo missão (treino guiado)

No card **Modo missão** do painel lateral:

1. Escolha a dificuldade — **Fácil** (anéis grandes, perto da pista), **Médio** ou **Difícil** (anéis pequenos e espalhados).
2. Clique em **Iniciar missão** e **decole**: o cronômetro começa no ar e para junto com a simulação.
3. Passe pelos **5 anéis na ordem** — o atual é o portal laranja pulsando; os próximos são ciano. Se o alvo sair da tela (ou ficar atrás de você), siga a **seta laranja** na borda da cena e a seta do HUD no topo (com distância em metros).
4. Ao passar pelo último anel, o banner mostra seu **tempo total** e o **melhor tempo** da dificuldade (salvo no navegador).
5. **Reiniciar missão** sorteia um novo percurso; **Desistir** encerra. Funciona igual com gestos, mouse ou teclado.

## 7. Conectar a um drone real (ESP32)

Requisitos: firmware gravado ([`firmware/README.md`](firmware/README.md)), **Chrome ou Edge** e a página em `http://localhost` ou `https` — Web Bluetooth não funciona em `file://`.

1. Ligue o ESP32. O LED pisca devagar, anunciando o BLE `LITO-DRONE`.
2. Clique em **Conectar ao drone real** e escolha o `LITO-DRONE` na janela do navegador.
3. O status fica **“Drone conectado · desarmado”**. Confira que as hélices estão longe de pessoas.
4. Clique em **Armar motores** e confirme.
5. Pilote com as mãos, mouse ou teclado — o app envia `roll,pitch,vertical` ~25 vezes por segundo.
6. Para parar: **Desarmar motores** ou **Desconectar drone**.

Segurança automática:

- Sem pacotes por 0,4 s o firmware corta os motores; em 1,5 s desarma sozinho.
- Se as mãos somem da câmera (pouso automático) ou você troca de aba, o app envia `DISARM`.
- O app **não** monitora a bateria real do drone.

## 7.1. Sensores de parede (6 direções)

Se o drone tem os 6 sensores de distância ligados (veja [`firmware/README.md`](firmware/README.md#sensores-de-distância-6-direções)), ele **para sozinho** antes de bater:

- Qualquer parede a **menos de 10 cm** na direção do movimento → aquele comando é zerado. O drone fica parado naquela direção e você escolhe outro caminho.
- O limite só libera de novo acima de 13 cm (histerese), para não ficar tremendo no limite.
- No app, o status do Bluetooth fica **amarelo com ⚠** e aparece um aviso, por exemplo: *“Parede a menos de 10 cm: frente. Movimento bloqueado nessa direção.”*
- Não há desvio automático: é uma proteção contra colisão, não um piloto automático.

Dica: no Monitor Serial do ESP32, digite `D` para ver as 6 leituras e confirmar que cada sensor está enxergando a parede.

> O firmware começa em **modo bancada** (saída a 30%, teste sem hélices) e é uma mixagem de empuxo: sem PID/IMU o quadricóptero não se estabiliza. Para voo real, use um flight controller.

## 8. Problemas comuns

| Sintoma | Solução |
| --- | --- |
| Botão da câmera não faz nada | Autorize a câmera no ícone do cadeado da barra de endereço. |
| “Não foi possível usar a câmera” | Use `http://localhost` (não `file://`) e verifique outra aba usando a webcam. |
| Gesto não reconhecido | Mostre a mão inteira, com a palma virada para a câmera, e melhore a luz. |
| O drone não sobe | Verifique se as duas mãos estão no gesto de indicador dobrado e se a esquerda está claramente acima da direita. |
| Sem som | Clique em qualquer lugar da página primeiro (política de áudio dos navegadores). |
| Botão “Conectar ao drone real” desabilitado | Use Chrome/Edge, em `http://localhost` ou `https`, com Bluetooth ligado. |
| Drone real desarmou sozinho | O app envia `DISARM` quando as mãos somem ou a aba fica oculta; no firmware, 1,5 s sem pacotes também desarma. Rearme. |
| Drone não vai para um lado | Pode ser o sensor de distância: parede a menos de 10 cm naquela direção bloqueia o comando (status ⚠ amarelo). Afaste-se ou comande outra direção. |
| Sensor sempre marca `--` (sem leitura) | Confira VCC 5 V + GND comum, o divisor no ECHO (1 kΩ + 2 kΩ) e o pino TRIG/ECHO no firmware. Teste com `D` no Monitor Serial. |
| `LITO-DRONE` não aparece na janela | Confira se o firmware subiu, se outro celular/PC está conectado e se o LED está piscando devagar. |
| Tudo escuro/sem cena | Recarregue a página com `Ctrl + F5`. |

Bom voo! 🚁🧡

---

Quer pilotar um drone de verdade? O firmware do ESP32 (BLE → 4 motores) está em [`firmware/README.md`](firmware/README.md), com pinagem, protocolo e avisos de segurança.
