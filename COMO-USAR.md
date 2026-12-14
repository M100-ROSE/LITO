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

- **Ativar câmera** → autorize o uso da webcam quando o navegador pedir.
  - Se o modelo do MediaPipe não carregar (sem internet) ou a câmera falhar, o app entra sozinho no **modo mouse**.
- **Pilotar no mouse** → controle pela posição do cursor sobre a cena.
- **Teclado** → funciona em qualquer modo.

## 3. Gestos

| Gesto | Efeito |
| --- | --- |
| ✊ Pinça fechada (polegar + indicador juntos) | Desce / pousa |
| 🤏 Pinça meio aberta | Paira no lugar |
| 🖐️ Pinça aberta / mão aberta | Sobe |
| ↔️ Mover a mão para o lado | Vai para o lado |
| ↻ Girar a mão devagar | Frente / trás |

O **anel laranja** entre o polegar e o indicador mostra o acelerador atual.

## 4. Teclado

| Tecla | Ação |
| --- | --- |
| `W` `A` `S` `D` ou setas | Direção (frente, esquerda, trás, direita) |
| `Espaço` | Subir |
| `Shift` | Descer |
| `R` | Reiniciar voo |

## 5. HUD

- **Altitude** em metros (escala: 10 unidades da simulação = 1 m).
- **Vel. horizontal** em km/h e **vel. vertical** em m/s.
- **Bateria**: abaixo de 20% o drone avisa e depois pousa sozinho.
- **Chip de estado** no rodapé da cena: `EM SOLO`, `DECOLANDO`, `PAIRANDO`, `DESCIDA`, `BATERIA ESGOTADA`.

## 6. Dicas de voo

1. Comece com a mão **meio aberta**, na altura do peito, a ~50 cm da câmera.
2. Abra a pinça devagar para subir — o acelerador tem **zona de paira** perto de 42%.
3. Para descer suave, **feche a pinça** aos poucos.
4. Se o drone for para o lado errado no seu gesto de inclinação, marque **“Inverter inclinação”**.
5. Se afastar a mão da câmera, o drone entende que você “soltou o controle” e pousa sozinho.
6. Use **Reiniciar voo** para recarregar a bateria e voltar ao ponto de decolagem.

## 7. Problemas comuns

| Sintoma | Solução |
| --- | --- |
| Botão da câmera não faz nada | Autorize a câmera no ícone do cadeado da barra de endereço. |
| “Não foi possível usar a câmera” | Use `http://localhost` (não `file://`) e verifique outra aba usando a webcam. |
| Leitura da mão instável | Melhore a luz do ambiente e mantenha a mão inteira no quadro. |
| Sem som | Clique em qualquer lugar da página primeiro (política de áudio dos navegadores). |
| Tudo escuro/sem cena | Recarregue a página com `Ctrl + F5`. |

Bom voo! 🚁🧡
