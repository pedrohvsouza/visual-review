# Revisão Visual

Extensão de Chrome para marcar elementos em qualquer site e abrir issues no GitHub ou no GitLab, sem backend. O contexto (URL, seletor CSS, texto do elemento, posição, viewport) sai do DOM.

![Página de uma loja com três pins numerados, o detalhe de uma anotação aberto e a barra do Modo Revisão](docs/pins.png)

## Instalar

1. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e escolha esta pasta.
3. Na página de configurações que se abre, adicione uma conta e um projeto. O Chrome pede acesso só aos sites do projeto.

| Provedor | Token |
| --- | --- |
| GitHub | Fine-grained, com leitura e escrita em **Issues** no repositório |
| GitLab | Pessoal ou de projeto, com o escopo `api`. Instâncias próprias funcionam: informe a URL base |

## Usar

1. Num site do projeto, clique em **Abrir Modo Revisão** ou aperte `Alt+R`.
2. Clique em **Marcar ponto** e depois no elemento. O clique não chega ao site. `Esc` cancela.
3. Escreva o comentário, ajuste prioridade e labels, e salve (`Ctrl+Enter`). A issue é criada e o pin aparece no ponto marcado.

![Modal de nova anotação, com comentário, prioridade e labels](docs/anotacao.png)

Clique num pin para ver o detalhe, resolver (fecha a issue, com uma nota opcional como comentário) ou reabrir.

Em um site sem projeto, o ícone da extensão oferece **Configurar este site**.

## Projetos e templates

- Um projeto liga um ou mais sites a um repositório: `localhost:3000`, `staging.meusite.com`, `*.meusite.com`. Sem porta, vale qualquer porta. Se dois projetos servem para a página, vence o mais específico.
- O template padrão vale para todos; cada projeto pode ter o seu. As variáveis estão listadas na página de configurações.

## Pins

Não há banco de dados: cada issue leva no corpo um comentário HTML oculto (`<!-- visual-review: {...} -->`) com o comentário, a prioridade, o caminho da página, o seletor e a posição. A extensão lê as issues do repositório e mostra as da página atual.

- Issues sem esse bloco não viram pin. Apagar o bloco ao editar a issue remove o pin.
- O pin vale para o mesmo caminho em todos os sites do projeto: o que foi marcado em produção aparece no `localhost`.
- Se o elemento não existir mais, o pin fica na posição da página em que foi marcado.
- São lidas as 1000 issues abertas mais recentes, e as 1000 fechadas quando **Incluir resolvidos** está ligado.

## Privacidade

- O token fica em `chrome.storage.local`, sem criptografia, e só o service worker e as páginas da extensão o leem. Ele só é enviado ao provedor da conta.
- A issue leva a URL completa, com a query string. O modal mostra a URL antes do envio: confira se não há nada sensível nela.
- O bloco oculto dos pins vai em toda issue, mesmo que o template não use esses dados.

## Limites

- Um `<iframe>` é marcado como um elemento só; o conteúdo dele não é acessível.
- Dentro de um web component, o elemento marcado é o próprio componente.

## Desenvolver

Não há build: edite `src/` e recarregue a extensão.

```sh
npm install
npm test            # unitários
npm run test:e2e    # extensão num Chromium real, com um GitLab falso
npm run screenshots # refaz as imagens deste README, com uma loja fictícia
```

O E2E usa o Chromium do Playwright em `~/.cache/ms-playwright`, ou o de `CHROME_BIN`. `SHOTS=pasta` salva capturas de tela.

## Licença

[GPLv3](LICENSE). As fontes em `fonts/` são IBM Plex, sob a [SIL Open Font License](fonts/OFL.txt).
