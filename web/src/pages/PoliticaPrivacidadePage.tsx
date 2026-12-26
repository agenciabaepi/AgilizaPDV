import { useEffect } from 'react'
import { LandingStaticPage } from '../components/landing/LandingStaticPage'
import { getMainAppUrl, getPlatformHost } from '../lib/loja-online'

export function PoliticaPrivacidadePage() {
  useEffect(() => {
    const previous = document.title
    document.title = 'Política de Privacidade | Agiliza'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <LandingStaticPage
      eyebrow="Privacidade"
      title="Política de Privacidade"
      lead="Esta política explica como o Agiliza trata dados pessoais de quem usa o sistema e de quem compra nas lojas online publicadas por ele."
    >
      <p className="landing-static-updated">Última atualização: 25 de dezembro de 2026.</p>

      <div className="landing-static-block">
        <h2>Quem é o responsável</h2>
        <p>
          O Agiliza é um sistema web de ponto de venda, gestão e loja online, disponível em{' '}
          <a href={getMainAppUrl()}>{getPlatformHost()}</a>. Para assuntos de privacidade, escreva para{' '}
          <a href="mailto:contato@agilizapdv.com.br">contato@agilizapdv.com.br</a>.
        </p>
        <p>
          Em relação à conta da loja, planos e uso do painel, o Agiliza atua como controlador. Em
          relação aos clientes finais da loja online, o lojista é o controlador dos dados da operação
          dele, e o Agiliza trata esses dados como operador, para prestar o serviço contratado.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Dados que coletamos</h2>
        <ul className="landing-static-list">
          <li>
            <strong>Conta e empresa:</strong> nome, e-mail, senha, nome da empresa, CNPJ e, quando
            preenchidos, endereço, telefone e demais dados cadastrais da loja.
          </li>
          <li>
            <strong>Operação:</strong> produtos, estoque, clientes, fornecedores, vendas, caixa,
            financeiro, usuários da equipe e registros necessários para o funcionamento do PDV.
          </li>
          <li>
            <strong>Assinatura:</strong> plano escolhido, status da cobrança e dados de pagamento
            tratados pelo processador (PIX). Não armazenamos a senha bancária do lojista.
          </li>
          <li>
            <strong>Notas fiscais:</strong> dados fiscais da empresa e, quando enviados, o certificado
            digital A1. A senha do certificado é armazenada de forma criptografada.
          </li>
          <li>
            <strong>Loja online:</strong> dados informados pelo comprador para cadastro, pedido,
            entrega e pagamento, além de avaliações e mensagens enviadas à loja.
          </li>
          <li>
            <strong>Uso técnico:</strong> registros de acesso, identificador de sessão e dados de
            navegação usados para manter o login, a segurança e o funcionamento do site.
          </li>
          <li>
            <strong>Medição de anúncios:</strong> páginas visitadas no site e no painel do Agiliza,
            clique no teste grátis, criação da conta e contratação de plano, com o valor pago. Veja
            “Cookies, armazenamento local e Meta Pixel”.
          </li>
        </ul>
      </div>

      <div className="landing-static-block">
        <h2>Para que usamos os dados</h2>
        <ul className="landing-static-list">
          <li>Criar e autenticar a conta, liberar o teste e operar o plano contratado.</li>
          <li>Processar vendas, estoque, financeiro, comissões e emissão de documentos fiscais.</li>
          <li>Publicar a loja online, receber pedidos e encaminhar pagamentos ao meio escolhido pela loja.</li>
          <li>Cobrar a assinatura, prevenir fraude e cumprir obrigações legais.</li>
          <li>Responder contatos e comunicar avisos sobre a conta ou o serviço.</li>
          <li>Medir o resultado dos nossos anúncios e direcionar a divulgação do Agiliza.</li>
        </ul>
        <p>
          As bases usadas, conforme o caso, são a execução do contrato, o cumprimento de obrigação
          legal e o legítimo interesse em manter o serviço seguro e funcional. A medição
          de anúncios com o Meta Pixel depende do seu consentimento, dado no aviso de cookies.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Com quem os dados são compartilhados</h2>
        <p>Compartilhamos dados apenas para o serviço funcionar e para medir os nossos anúncios:</p>
        <ul className="landing-static-list">
          <li>Infraestrutura de hospedagem e banco de dados que mantém o sistema no ar.</li>
          <li>Processador de pagamento da assinatura do Agiliza, para cobrança via PIX.</li>
          <li>
            Mercado Pago, quando a loja ativa esse meio na loja online. O pagamento do pedido é
            processado na conta Mercado Pago configurada pelo próprio lojista.
          </li>
          <li>
            Autoridades fiscais e prestadores ligados à emissão de NFC-e e NF-e, quando a loja emite
            documento fiscal.
          </li>
          <li>
            Meta (Facebook e Instagram), se você aceitar os cookies, que recebe os dados de medição de anúncios pelo Meta Pixel e
            pode tratá-los fora do Brasil.
          </li>
          <li>Autoridades públicas, quando houver obrigação legal ou ordem válida.</li>
        </ul>
        <p>Não vendemos dados pessoais.</p>
      </div>

      <div className="landing-static-block">
        <h2>Loja online</h2>
        <p>
          Cada loja publicada no Agiliza é operada pelo lojista. Cabe a ele informar aos clientes
          a política de privacidade, os termos, as trocas e a entrega da própria loja. O comprador da
          loja online se relaciona com o lojista para pedidos, entregas e atendimento.
        </p>
        <p>
          Dados de cartão informados no checkout do Mercado Pago são tratados por esse processador.
          O Agiliza não guarda o número completo do cartão.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Por quanto tempo guardamos</h2>
        <p>
          Mantemos os dados enquanto a conta estiver ativa e pelo prazo necessário para cumprir
          obrigações legais, fiscais e de defesa de direitos. Dados da operação da loja permanecem
          disponíveis ao lojista enquanto a conta existir. Depois do encerramento, podemos reter o
          mínimo exigido por lei ou para resolver pendências de cobrança e segurança.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Segurança</h2>
        <p>
          Usamos conexão criptografada (HTTPS), controle de acesso por conta e criptografia da senha
          do certificado digital. Nenhum sistema é livre de risco. O lojista deve proteger o acesso
          dos usuários da equipe e as credenciais de integrações, como Mercado Pago.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Cookies, armazenamento local e Meta Pixel</h2>
        <p>
          Usamos armazenamento no navegador para manter a sessão de login e preferências necessárias
          ao funcionamento do painel e da loja online. Não usamos esse mecanismo para vender perfis
          de navegação a terceiros.
        </p>
        <p>
          No site e no painel do Agiliza também usamos o Meta Pixel, uma ferramenta da Meta que
          mede o resultado dos nossos anúncios. Ele só é carregado depois que você clica em “Aceitar” no
          aviso de cookies; se você recusar, não é carregado. Quando ativo, ele pode gravar cookies e envia à Meta o endereço da
          página visitada, dados técnicos como endereço IP e navegador, e os eventos de clique no teste
          grátis, criação da conta e contratação de plano, com o valor. A Meta pode associar esses
          dados à sua conta no Facebook ou no Instagram e usá-los conforme a{' '}
          <a href="https://www.facebook.com/privacy/policy/" target="_blank" rel="noopener noreferrer">
            política de privacidade dela
          </a>
          . Para saber se uma cobrança gerada foi paga, guardamos no navegador uma anotação dela.
        </p>
        <p>
          Não incluímos nesses eventos nome, e-mail, CNPJ, senha nem os dados de vendas e clientes da
          sua loja. Guardamos a sua escolha no navegador, e você pode mudá-la quando quiser em
          “Preferências de cookies”, no rodapé do site, sem perder o acesso ao sistema. Também pode
          ajustar o uso desses dados nas preferências de anúncios da sua conta na
          Meta. As lojas online não usam o nosso pixel: cada lojista pode ativar o dele e deve informar
          isso aos próprios clientes.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Direitos de quem tem dados pessoais</h2>
        <p>
          Você pode pedir confirmação de tratamento, acesso, correção, portabilidade, informação
          sobre compartilhamentos e, quando cabível, exclusão ou oposição. Pedidos da conta do
          Agiliza podem ser enviados para{' '}
          <a href="mailto:contato@agilizapdv.com.br">contato@agilizapdv.com.br</a>. Pedidos sobre uma
          compra feita em uma loja online devem ser direcionados primeiro ao lojista responsável
          pela loja.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Crianças e adolescentes</h2>
        <p>
          O Agiliza é um serviço para empresas. Não coletamos intencionalmente dados de crianças.
          Se você acredita que dados de um menor foram enviados sem a base adequada, entre em contato
          para que possamos avaliar a exclusão.
        </p>
      </div>

      <div className="landing-static-block">
        <h2>Alterações</h2>
        <p>
          Esta política pode ser atualizada quando o serviço ou a lei mudarem. A data no topo da
          página indica a versão vigente. O uso continuado do Agiliza depois da publicação vale
          como ciência da versão atual.
        </p>
      </div>

      <div className="landing-static-actions">
        <a href="/termos-servico" className="btn btn--outline btn--md">
          Termos de serviço
        </a>
        <a href="/#/contato" className="btn btn--primary btn--md">
          Falar com a gente
        </a>
      </div>
    </LandingStaticPage>
  )
}
