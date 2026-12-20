# Fábrica de Conteúdo

Instruções para Claude Code, Codex e outros agentes. Nesta pasta, os arquivos citados abaixo valem mais que a versão instalada do plugin `fabrica-conteudo`, que pode estar desatualizada.

- Antes de criar, editar ou agendar conteúdo, leia `plugins/fabrica-conteudo/skills/fabrica-conteudo/SKILL.md`. É a regra completa: marca, layouts, formato do spec, textos e revisão.
- O passo a passo de cada tarefa está em `plugins/fabrica-conteudo/commands/` (`criar-post.md`, `criar-video.md`, `agendar.md`…). Onde aparecer `$ARGUMENTS`, use o pedido do usuário.
- Rode tudo a partir desta pasta: `node motor/render.mjs <spec.json>`, `node motor/planner.mjs …`.
- `motor/` e `estudio/` aqui na raiz são a cópia instalada (fora do git). O código-fonte fica em `plugins/fabrica-conteudo/`.
- Nunca leia nem mostre arquivos `.env`.
- **Nunca agende nem publique sem o usuário confirmar peça, conta, data e hora nesta conversa.**
