# BugCue 0.1.1

Sistema de captura, documentação e gerenciamento de falhas em aplicações web.

## Problema e objetivo

Relatos de erros enviados por mensagens ou chamados frequentemente não incluem o contexto necessário para reproduzir uma falha. O BugCue reúne a descrição do usuário, evidências visuais e informações técnicas em um relatório organizado, auxiliando desenvolvedores e profissionais de suporte e QA na investigação. A plataforma não corrige bugs automaticamente.

## Funcionalidades

- Cadastro, autenticação e recuperação de conta.
- Cadastro e configuração de projetos; widget JavaScript incorporável em sites externos.
- Captura da área visível da página (viewport), considerando a rolagem, com seleção, redimensionamento, anotações, recaptura e cancelamento. A imagem é opcional.
- Coleta configurável de erros do console e falhas de requisições fetch, além de informações do navegador, sistema operacional, página e resolução.
- Painel de relatórios com status, prioridades e comentários internos.
- Armazenamento privado de capturas, controle de acesso por projeto e validação de dados.

A captura utiliza html2canvas para renderizar o conteúdo web; não é uma captura nativa de todo o monitor. Conteúdo externo, iframes e alguns estilos podem ter limitações de renderização.

## Arquitetura

| Camada | Tecnologia |
| --- | --- |
| Painel | React, TypeScript, Vite |
| Widget externo | JavaScript/TypeScript, Shadow DOM, html2canvas |
| API | Node.js, Fastify, Zod |
| Banco de dados | SQLite local; PostgreSQL (Supabase) em produção; Drizzle ORM |
| Armazenamento | Arquivos privados locais ou Supabase Storage privado |
| Testes | Vitest e Playwright |
| Implantação | Docker e Render |

Fluxo: site integrado → widget → API → banco/armazenamento → painel do desenvolvedor.

## Execução local

Requisitos: Git, Node.js 24.16.0 e npm.

```bash
git clone https://github.com/aserginho06/bugcue.git
cd bugcue
npm ci
```

O repositório é privado: a clonagem exige uma conta autorizada. Copie `.env.example` para `.env` (no CMD do Windows, use `copy .env.example .env`; no Linux/macOS, `cp .env.example .env`).

```bash
npm run db:migrate
npm run server:dev
```

Em outro terminal, na mesma pasta:

```bash
npm run dev
```

Painel: http://localhost:5173. API: http://127.0.0.1:3001. A rota `/health` retorna apenas `{"status":"ok"}`. As capturas locais ficam sob `UPLOAD_DIR`, que não deve ser público.

## Demonstração e integração

1. Abra o painel e faça login ou cadastre uma conta.
2. Crie um projeto e configure a URL do site que receberá o widget.
3. Use as instruções da tela de instalação do projeto para incorporar o script.
4. Abra o site integrado, registre um problema e, opcionalmente, capture e selecione uma região visível.
5. Envie o relatório e consulte a evidência e os dados técnicos no painel.
6. Atualize a prioridade, o status e os comentários.

A rota `/demo` oferece uma demonstração. O arquivo `public/external-demo.html` também é utilizado nos testes de integração de um site HTML externo. Para disponibilizar o bundle do widget, execute `npm run build` e utilize o ambiente de preview/servidor apropriado.

## Testes e validação

```bash
npm run validate
```

Esse comando verifica formatação, lint, testes unitários, testes do servidor, compilação e smoke test de navegador. Para executar especificamente os testes de captura e o fluxo de navegador:

```bash
npm run test -- src/services/screenshot.test.ts
npm run build
npm run test:smoke
```

O pretest do smoke instala o Chromium do Playwright. O smoke test inclui um cenário de regressão: cria uma página com três faixas coloridas, rola até a faixa central verde e verifica as dimensões e amostras de pixels tanto da prévia do widget externo quanto da imagem recebida no painel. Se aparecer conteúdo fora da área visível, o teste deve falhar. A existência dos testes não equivale a um resultado aprovado; execute-os no ambiente de avaliação.

## Segurança e limites

- Operações autenticadas exigem a origem exata da aplicação; relatórios do widget exigem a origem cadastrada do projeto.
- As capturas têm limite de 800 KB e acesso por rota autenticada. Campos de senha e elementos explicitamente marcados com `data-bugcue-private` são excluídos da renderização.
- A telemetria aplica filtros para determinados dados sensíveis; isso não substitui uma revisão de privacidade da aplicação integrada.
- O plano gratuito permite 3 projetos por usuário, 100 relatórios por projeto e 20 comentários por relatório.
- Nunca publique o arquivo `.env`, chaves de serviço ou arquivos privados de usuários.

## Implantação em produção (opcional)

A apresentação e a avaliação podem ocorrer localmente; não é necessário hospedar a aplicação.

### Supabase

1. Crie um projeto Supabase e obtenha a conexão PostgreSQL com TLS, usando o pooler adequado a um servidor persistente.
2. Crie o bucket indicado por `SUPABASE_BUCKET` e mantenha-o privado, sem política de leitura pública.
3. Em produção, execute `npm run db:migrate:prod && npm run server:start`. As migrações pendentes são aplicadas em ordem, dentro de uma transação com bloqueio, antes da inicialização do Fastify.
4. Mantenha `SUPABASE_SERVICE_ROLE_KEY` exclusivamente no servidor; não use prefixo `VITE_` nem argumentos de build.

### Render

Crie um Blueprint a partir de `render.yaml` e configure:

- `APP_ORIGIN`: origem HTTPS final, sem caminho adicional.
- `DATABASE_URL`: conexão PostgreSQL do Supabase.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_BUCKET`.
- `RESEND_API_KEY` e `EMAIL_FROM`: chave de servidor e remetente em domínio verificado no Resend.

O Docker compila o painel, o widget e a API. Use `npm run db:migrate:prod && npm run server:start` como Docker Command. Falhas de migração interrompem a inicialização. O front-end em produção usa a mesma origem por padrão, dispensando `VITE_API_URL`. Recuperação de conta e verificação opcional de e-mail usam Resend; códigos expiram em 15 minutos, são armazenados como hashes e não são registrados em logs. A inicialização de produção rejeita configuração de e-mail ausente.

## Backup e restauração local

Os scripts se aplicam apenas ao adaptador SQLite/arquivos locais; o destino da restauração deve estar vazio.

```bash
npm run backup -- ./backups/2026-09-24
npm run restore -- ./backups/2026-09-24
```

Em produção, use os recursos de backup/exportação do Supabase e as ferramentas de Storage.

## Estado e limitações

O projeto está na fase de MVP. Equipes, pagamentos, analytics avançado, IA, domínios personalizados e telemetria de XMLHttpRequest estão fora do escopo atual. A migração automática de dados SQLite para PostgreSQL não está incluída. Serviços gratuitos de hospedagem podem suspender ou limitar recursos. Automação de backups de produção, múltiplas regiões e notificações adicionais por e-mail também estão fora do escopo.

Código-fonte: https://github.com/aserginho06/bugcue
