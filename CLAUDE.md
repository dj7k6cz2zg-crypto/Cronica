# Crônica — regras do projeto

- App pessoal (PWA, português do Brasil) publicado pelo GitHub Pages a partir da branch `claude/busy-mccarthy-kfjb0f`: https://dj7k6cz2zg-crypto.github.io/Cronica/ — usado por mais de uma pessoa.
- **Toda mudança em arquivos do app precisa chegar a todos os aparelhos:** rode `npm run versao` antes de commitar (sobe a versão em `sw.js`, `js/app.js` e `package.json`). `npm test` falha se arquivos do app mudarem sem a versão subir.
- Depois de mudar: `npm test` e `npm run e2e`, commit, push e conferir o deploy do Pages (`gh api repos/dj7k6cz2zg-crypto/cronica/actions/runs?per_page=1`).
- XP é sempre decidido pelo app (`js/engine.js`), nunca pela pessoa. Lógica nova vai no núcleo (`js/engine.js`) com teste em `tests/engine.test.js`.
- Nada de "dia livre" ou "dia corrido": o app cria hábitos encaixando missões no tempo livre real.
- Falhar custa XP (`applyPenalties`, recaídas): metade do XP da missão não feita, ¼ em meta começada, −10/−6 em recaída. Punitivo na medida, sempre com caminho de volta.
- APK desatualizado é bloqueado pelo app (tela de atualização obrigatória comparando com a última Release).
- Android: o APK (`android/`) só abre o site publicado; mudanças no app chegam sem novo APK. Mudou algo em `android/`, o GitHub Actions gera e publica o APK em Releases (link fixo `releases/latest/download/cronica.apk`). Nunca troque `android/app/cronica.keystore`: com outra chave, a atualização exigiria desinstalar e apagaria os dados.
- Nomes: desafios são **Quests**; o checklist do dia é a **Quest diária**. Quest de sequência (5/10/15/30/60 dias): um dia sem zerar a quest diária zera a contagem e custa XP (desistir também, exceto no dia em que foi firmada); completar dá selo + XP.
- Patentes (`TIERS`, `applyTier`): a cada patente as missões do plano não editadas ficam mais exigentes, o bônus da quest diária sobe e as falhas pesam mais. Marcos (molduras/emblemas) desbloqueiam por nível e selos e, conquistados, ficam (`state.marcos`).
