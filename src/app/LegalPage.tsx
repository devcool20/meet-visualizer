import "./help.css";
import {Link} from 'react-router';

const privacy=[
['What Orumi does','Orumi helps you ask questions about selected documents and display answers and charts during meetings. This policy applies to orumi.live and its connected document features.'],
['Information we access','We process account identifiers and profile details provided at sign-in, documents you upload or select, extracted text and tables, search indexes, questions, generated cards, and operational logs. Optional analytics help us understand usage and failures. Meeting features may process voice transcripts and participant information needed to provide the session.'],
['Google Drive and Notion','Connecting Google Drive requests read-only access so you can browse supported file names and select files. Only files you select for import are uploaded to Orumi for indexing. We do not edit your Drive files. Selected Notion pages are read for text and tables. Connecting an account does not automatically import every document.'],
['How information is used and shared','Selected content is stored and indexed to retrieve relevant information, generate answers and charts, and serve the meetings you choose. Hosting, database, authentication, analytics and AI processing providers process information as needed to operate these features. Relevant document excerpts and questions may be sent to configured AI providers. Cards presented in a meeting can be seen by its participants. Do not present confidential information to an audience that should not receive it.'],
['Google data and Limited Use','Orumi uses Google user data to provide the document features you request. We do not sell Google user data, use it for advertising, or use it to train generalized AI models. Human access is limited to your explicit consent, security investigation, legal obligations, or aggregated operations permitted by Google policies. Orumi adheres to the Google API Services User Data Policy, including its Limited Use requirements.'],
['Storage and security','Imported copies and their extracted indexes are retained in your vault until removed. Access tokens may be held temporarily for the connection session. Browser storage may retain preferences and import selections. We use authenticated access and access controls to protect private vaults. No storage or transmission system can guarantee absolute security.'],
['Your choices and deletion','You can remove documents or delete a vault from the dashboard. Unselecting an imported document and applying the selection removes the imported copy through the available selection controls. Ending a connection session does not itself delete imported copies. Revoke Google access in your Google Account third-party connections settings. This stops future access, but you must separately delete previously imported documents. Operational logs and provider backups may persist under their retention schedules. Contact us for account or data requests.'],
['Changes and contact','We update this policy when our practices change. For privacy questions, access or deletion requests, contact the Orumi team through the project support channel linked below.']
];
const terms=[
['Using Orumi','These terms govern use of Orumi at orumi.live. By using the service, you agree to these terms and the Privacy Policy. If you do not agree, stop using the service.'],
['Your account and content','Keep your account secure and provide accurate information. You retain ownership of your content. You grant Orumi permission to store, process and display it as needed to provide the features you request. Only upload or connect content you are authorized to use.'],
['Connected services','Google Drive and Notion are optional third-party services with their own terms. You choose which documents to import. Imported files are snapshots and may become outdated. Removing a connection does not automatically delete imported copies. You are responsible for choosing the documents and meeting audiences that may receive their information.'],
['Acceptable use','Do not use Orumi unlawfully, infringe others’ rights, upload malicious content, attempt unauthorized access, or disrupt the service. Respect the privacy and recording or transcription requirements that apply to your meetings and participants.'],
['Answers and availability','AI-generated answers, calculations, extractions and charts can contain errors or omit context. Check important conclusions against the source documents. The service is provided as available, and features and performance may change. We do not guarantee uninterrupted availability or the accuracy of every answer.'],
['Responsibility and ending use','To the extent allowed by applicable law, Orumi disclaims implied warranties and liability for indirect or consequential losses arising from use of the service. Nothing here excludes rights or liabilities that cannot lawfully be excluded. We may restrict access for misuse or security reasons. You can stop using Orumi and remove your stored documents through the dashboard.'],
['Changes and contact','Updated terms will be published here. Material changes apply prospectively as permitted by law. For service questions or complaints, contact the Orumi team through the project support channel linked below.']
];
export default function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const title = kind === 'privacy' ? 'Privacy Policy' : 'Terms of Service';
  const sections = kind === 'privacy' ? privacy : terms;

  return (
    <div className="guide-page legal-page">
      <header>
        <Link to="/" className="guide-logo">Orumi</Link>
        <Link to="/" className="legal-home">Back to home</Link>
      </header>
      <main className="legal-document">
        <h1>{title}</h1>
        <p className="legal-date">Updated <time dateTime="2026-12-19">19 December 2026</time></p>
        {sections.map(([heading, body]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        <div className="legal-resources">
          <p>
            <a href="https://github.com/devcool20/meet-visualizer/issues">Contact Orumi support</a>
            {' · Please keep personal documents and private account details out of public support requests.'}
          </p>
          {kind === 'privacy' && <p>
            <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>
            {' · '}
            <a href="https://myaccount.google.com/connections">Manage Google access</a>
          </p>}
        </div>
      </main>
      <footer>
        <Link to="/">Orumi</Link>
        <Link to="/privacy" aria-current={kind === 'privacy' ? 'page' : undefined}>Privacy Policy</Link>
        <Link to="/terms" aria-current={kind === 'terms' ? 'page' : undefined}>Terms of Service</Link>
        <Link to="/help">Help</Link>
      </footer>
    </div>
  );
}
