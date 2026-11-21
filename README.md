# Finanças PWA

App de controle financeiro pessoal para iPhone, feito como PWA (web app instalável). Não precisa de Mac nem de conta Apple Developer.

- Os dados ficam **no próprio iPhone** (IndexedDB) e o app funciona offline.
- Sincroniza com uma **planilha Google** na conta de cada pessoa. Cada conta tem seus próprios dados.
- Exporta para **Excel (.xlsx)** e faz **backup .json**. No iPhone, use "Salvar em Arquivos" para guardar no iCloud Drive.

## Instalar no iPhone

1. Abra o endereço do app no **Safari**.
2. Toque em **Compartilhar → Adicionar à Tela de Início**.
3. Abra sempre pelo ícone da Tela de Início.

## Configurar o Google Planilhas (uma vez)

1. Acesse https://console.cloud.google.com, crie um projeto (ex.: `financas-pwa`).
2. **APIs e serviços → Biblioteca**: ative a **Google Sheets API** e a **Google Drive API**.
3. **Tela de consentimento OAuth**: tipo **Externo**, preencha nome e e-mail. Em **Público-alvo / Usuários de teste**, adicione o seu Gmail e o da sua esposa.
4. **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**
   - Origens JavaScript autorizadas: `https://tel87053812-spec.github.io`
   - URIs de redirecionamento autorizados: `https://tel87053812-spec.github.io/financas-pwa/`
5. Copie o **Client ID** (termina em `.apps.googleusercontent.com`).
6. No app: **Ajustes → cole o Client ID → Conectar / sincronizar**.

Na primeira vez, o app cria na sua conta a planilha **"Finanças App (não renomear abas)"**, com as abas `Lancamentos` e `Categorias`.

O escopo usado é `drive.file`: o app só enxerga os arquivos que ele mesmo criou, não o resto do seu Drive.

### Observações

- O login do Google dura cerca de 1 hora. Depois disso, o ícone ☁︎ mostra "pendente". É só tocar nele para entrar de novo e sincronizar. Os lançamentos nunca se perdem, porque ficam salvos no iPhone primeiro.
- Conflitos são resolvidos pela data de alteração: vale a versão mais recente de cada lançamento.
- Lançamentos excluídos ficam na planilha com `Excluido = SIM`, para a exclusão chegar a outros aparelhos. Filtre por essa coluna no Power BI.

## Publicar atualizações

Ao alterar arquivos, troque a versão em `sw.js` (`CACHE`) e em `app.js` (`VERSAO`). Assim o iPhone baixa a versão nova.
