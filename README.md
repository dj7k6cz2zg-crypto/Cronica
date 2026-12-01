# Crônica

Aplicativo pessoal de saúde, hábitos e performance, com progressão de RPG. Feito como PWA para iPhone: instala pela Tela de Início, funciona offline e guarda tudo só no aparelho. Não tem conta, assinatura nem servidor.

## Instalar no iPhone

1. Abra o endereço publicado **no Safari**.
2. Toque em **Compartilhar** (quadrado com seta) → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra o Crônica pelo ícone. Depois do primeiro carregamento, ele funciona sem internet.

> O app instalado na Tela de Início tem um armazenamento separado do Safari. Use sempre o ícone e exporte backups de vez em quando em **Ajustes → Backup → Exportar**. A cópia pode ficar no app Arquivos ou no iCloud Drive.

## O que tem

- **Conversa inicial** com uma pergunta por tela: prioridades (até 3, em ordem), o que é fácil, o que é difícil, frequência atual de treino, dias e períodos, fins de semana, tempo em dia normal e em dia corrido, e acompanhamento privado de cigarro e álcool (desligado por padrão). Dá para voltar, pular e rever tudo depois. O plano muda de fato conforme as respostas e é explicado em uma frase; cada sugestão pode ser trocada ou removida.
- **Hoje**: a próxima ação recomendada (considera prioridade, período, horário e dia corrido), até 3 prioridades e uma barra de registros rápidos ao alcance do polegar. A tela separa missões agendadas, hábitos registrados quando acontecem, tarefas únicas e o desafio semanal.
  - *Água na rotina*: gatilhos reais. Cada pausa planejada vale 5 XP de Vitalidade; registros extras ficam no histórico sem XP.
  - *Salada no almoço*: começa em 2 dias escolhidos e vale 10 XP de Vitalidade.
  - *Segurei a vontade*: “Não fumei” e “Não bebi” são independentes. A primeira escolha do dia nesse grupo vale 15 XP de Disciplina; as seguintes ficam como conquistas. O contexto é opcional, e nunca se perde XP.
  - *Bloco de foco*: tarefa + 5/10/15 min, vale 10 XP de Foco. O tempo é recalculado ao voltar ao app.
  - *Treino, descanso planejado e recuperação*: o app registra a sessão, sem prescrever carga. Os dias sem treino são descanso e não quebram sequência.
  - *Sono*: premia começar a desacelerar no horário escolhido.
  - “Hoje está corrido”: versão menor, reagendar ou liberar. “Dia livre” preserva as sequências.
- **Missões**: criar, editar, pausar e arquivar sem apagar o histórico. A aba também tem um catálogo de sugestões, cada uma com ação, critério e motivo.
- **Ficha**: nível geral, atributos (Força, Vitalidade, Disciplina e Foco, além dos herdados da Trilha), barras e XP restante, o que contribuiu para cada atributo, em que você evoluiu, hábitos que estão funcionando e o desafio que faz sentido agora.
- **Desafio adaptativo**: nível (XP) é separado de dificuldade. A revisão semanal pergunta como foi, propõe subir só com regularidade e esforço “tranquilo” (por exemplo, salada de 2→3) e oferece outro dia ou outro gatilho quando não deu certo. Água e treino nunca aumentam sozinhos.
- **Desafio semanal**: Dupla constante, Variedade ou Retomada, com duas ações que você escolhe. Conta o que já foi registrado, sem exigir registro duplo.
- **Histórico**: linha do tempo por dia com cada missão marcada como concluída, pendente, livre, reagendada, versão menor ou não feita. Inclui resumo semanal com números reais e XP por atributo. Detalhes de cigarro e álcool podem ser ocultados.
- **Animações**: o selo reage ao toque, o XP sobe da ação e a barra do atributo enche. Ao subir de nível, uma runa de bronze se abre em ouro (“Disciplina alcançou o nível 3”), e o XP excedente vai para o nível seguinte. O ajuste “Reduzir Movimento” do iPhone é respeitado.
- **Backup** JSON (exportar/importar/colar), com validação e sem duplicar: cada registro tem um id, então importar o mesmo arquivo de novo não soma XP.
- **Demonstração** em `?demo=1`, com dados de exemplo guardados em uma chave separada (`cronica-demo`).

## Regras de XP

- 100 XP por nível, tanto no total geral quanto em cada atributo. Exemplo: Disciplina 190 XP (nível 2, 90/100) + 15 = 205, nível 3 com 5/100. O total geral soma esses 15 uma única vez.
- Cada ação gera um registro com id próprio. Concluir uma missão agendada usa a chave `missão + dia`; cada gatilho de água usa `missão + dia + gatilho`; o foco usa o id do cronômetro. Toques repetidos em menos de 1,5 s são ignorados.
- Desfazer remove o registro e recalcula totais, barras e níveis. Se o registro removido era o que valia XP no grupo do dia, o XP passa para o próximo registro do mesmo grupo.

## Migração da Trilha

O Crônica lê o formato antigo `trilha-v1` (`missions`, `logs`, `profile`):

- Registros antigos sem id recebem um id estável, calculado a partir do conteúdo, então importar duas vezes não duplica.
- Atributos antigos (Inteligência, Prosperidade e qualquer outro) são preservados com o XP.
- Missões antigas entram **pausadas**, para não poluir o novo plano.

**Importante:** o endereço novo **não consegue ler** o armazenamento do endereço antigo. Os dados precisam vir por arquivo ou texto (Ajustes → Migração da Trilha). Se a Trilha estiver publicada no mesmo domínio do Crônica, a migração acontece automaticamente na primeira abertura, e a chave antiga é mantida. Em **Ajustes**, o app diferencia “migração realizada” de “compatibilidade preparada”.

## Executar localmente

Não há etapa de build: são arquivos estáticos.

```bash
python3 -m http.server 8080
# abra http://localhost:8080
```

## Testes

```bash
npm test          # regras do núcleo (XP, níveis, plano, sequências, desafios, importação)
npm run e2e       # navegador (Playwright + Chromium) em tela de iPhone
```

## Publicar

Qualquer hospedagem estática com HTTPS serve. O service worker exige HTTPS.

- **GitHub Pages**: Settings → Pages → *Deploy from a branch* → escolha a branch e a pasta `/ (root)`. O app usa caminhos relativos e funciona em subpasta (`usuario.github.io/cronica/`).
- **Netlify / Cloudflare Pages / Vercel**: publique a pasta inteira, sem comando de build.

Ao publicar uma nova versão, altere `VERSION` em `sw.js` para que os aparelhos baixem os arquivos novos. O app atualiza na próxima vez em que for aberto com internet.

## Estrutura

```
index.html            página, metadados do iPhone e ícones SVG
manifest.webmanifest  instalação (nome, ícones, cores)
sw.js                 cache offline
css/app.css           identidade visual
js/engine.js          regras puras (testáveis): XP, missões, plano, desafios, backup
js/app.js             interface
js/anim.js            animações
js/store.js           armazenamento local (chave cronica-v2)
js/util.js            datas locais e utilidades
fonts/                Cinzel e EB Garamond (licença OFL), embutidas para uso offline
icons/                ícone próprio (SVG + PNG)
tests/                testes
```
