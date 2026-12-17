import {
  completeInvoice,
  generateXml,
  validateInvoice,
  type DraftInvoice,
} from '../../src/index.js';
import { escapeHtml, query } from './dom.js';

const base = (): DraftInvoice => ({
  FatturaElettronicaHeader: {
    DatiTrasmissione: {
      IdTrasmittente: { IdPaese: 'IT', IdCodice: '12345670017' },
      ProgressivoInvio: '00001',
      FormatoTrasmissione: 'FPR12',
      CodiceDestinatario: 'ABCDEFG',
    },
    CedentePrestatore: {
      DatiAnagrafici: {
        IdFiscaleIVA: { IdPaese: 'IT', IdCodice: '12345670017' },
        Anagrafica: { Denominazione: 'Rossi Servizi SRL' },
        RegimeFiscale: 'RF01',
      },
      Sede: {
        Indirizzo: 'Via Roma 1',
        CAP: '00100',
        Comune: 'Roma',
        Provincia: 'RM',
        Nazione: 'IT',
      },
    },
    CessionarioCommittente: {
      DatiAnagrafici: {
        IdFiscaleIVA: { IdPaese: 'IT', IdCodice: '00743110157' },
        Anagrafica: { Denominazione: 'Bianchi SPA' },
      },
      Sede: {
        Indirizzo: 'Via Milano 2',
        CAP: '20100',
        Comune: 'Milano',
        Provincia: 'MI',
        Nazione: 'IT',
      },
    },
  },
  FatturaElettronicaBody: [
    {
      DatiGenerali: {
        DatiGeneraliDocumento: {
          TipoDocumento: 'TD01',
          Divisa: 'EUR',
          Data: '2026-12-01',
          Numero: '1',
        },
      },
      DatiBeniServizi: {
        DettaglioLinee: [
          {
            Descrizione: 'Consulenza',
            Quantita: '2.00',
            PrezzoUnitario: '100.00',
            AliquotaIVA: '22.00',
          },
        ],
      },
    },
  ],
});

interface Sample {
  readonly label: string;
  readonly tone: 'good' | 'bad';
  readonly make: () => unknown;
}

/** A complete invoice, so that wrong values can be set on the calculated parts. */
const complete = (): ReturnType<typeof completeInvoice> => completeInvoice(base());

const SAMPLES: readonly Sample[] = [
  { label: 'Valid invoice', tone: 'good', make: base },
  {
    label: 'Two lines, two VAT rates',
    tone: 'good',
    make: () => {
      const draft = base();
      draft.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee.push({
        Descrizione: 'Libro',
        PrezzoUnitario: '19.90',
        AliquotaIVA: '4.00',
      });
      return draft;
    },
  },
  {
    label: 'Exempt, with Natura',
    tone: 'good',
    make: () => {
      const draft = base();
      const line = draft.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee[0];
      if (line) Object.assign(line, { AliquotaIVA: '0.00', Natura: 'N4' });
      return draft;
    },
  },
  {
    label: 'Wrong VAT amount',
    tone: 'bad',
    make: () => {
      const invoice = complete();
      const summary = invoice.FatturaElettronicaBody[0]?.DatiBeniServizi.DatiRiepilogo[0];
      if (summary) summary.Imposta = '44.02';
      return invoice;
    },
  },
  {
    label: 'Zero rate without Natura',
    tone: 'bad',
    make: () => {
      const draft = base();
      const line = draft.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee[0];
      if (line) line.AliquotaIVA = '0.00';
      return draft;
    },
  },
  {
    label: 'Wrong check digit',
    tone: 'bad',
    make: () => {
      const draft = base();
      draft.FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.IdFiscaleIVA.IdCodice =
        '12345670010';
      return draft;
    },
  },
  {
    label: 'Missing description',
    tone: 'bad',
    make: () => {
      const draft = base();
      const line = draft.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee[0] as
        Record<string, unknown> | undefined;
      if (line) delete line['Descrizione'];
      return draft;
    },
  },
];

const pretty = (value: unknown): string => JSON.stringify(value, null, 2);

export function createPlayground(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'playground';
  root.innerHTML = `
    <div class="pg-controls">
      <div class="field">
        <label for="pg-json">Invoice as JSON</label>
        <textarea id="pg-json" class="pg-input pg-textarea" rows="16" spellcheck="false" autocomplete="off" aria-describedby="pg-hint"></textarea>
        <p class="hint" id="pg-hint">Edit it freely. Totals you leave out are calculated for you, ones you write are checked.</p>
      </div>
      <div class="field field-select">
        <label for="pg-version">Schema version</label>
        <select id="pg-version">
          <option value="1.2.3">1.2.3 (in force)</option>
          <option value="1.2.4">1.2.4 (from 11 January 2027)</option>
        </select>
      </div>
    </div>
    <div class="samples" role="group" aria-label="Try an example">
      <span class="samples-label">Try:</span>
      ${SAMPLES.map((sample, index) => `<button type="button" class="chip chip-${sample.tone}" data-sample="${String(index)}">${escapeHtml(sample.label)}</button>`).join('')}
    </div>
    <div class="result" aria-live="polite" aria-atomic="true"></div>`;

  const textarea = query<HTMLTextAreaElement>('#pg-json', root);
  const version = query<HTMLSelectElement>('#pg-version', root);
  const result = query<HTMLElement>('.result', root);

  const update = (): void => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(textarea.value);
    } catch (error) {
      result.innerHTML = status(
        'bad',
        'This is not valid JSON',
        escapeHtml(error instanceof Error ? error.message : 'Parse error'),
      );
      return;
    }
    const options = {
      schemaVersion: version.value === '1.2.4' ? ('1.2.4' as const) : ('1.2.3' as const),
    };
    const invoice = looksLikeDraft(parsed) ? safeComplete(parsed) : parsed;
    const outcome = generateXml(invoice, options);
    if (outcome.valid) {
      result.innerHTML =
        status('good', 'Valid', 'The schema and the SdI business rules are satisfied.') +
        `<pre class="pg-xml" tabindex="0"><code>${escapeHtml(outcome.xml)}</code></pre>`;
      return;
    }
    const issues = validateInvoice(invoice, options).errors;
    result.innerHTML =
      status(
        'bad',
        `${String(issues.length)} problem${issues.length === 1 ? '' : 's'} found`,
        'The SdI would reject this file.',
      ) +
      `<ul class="pg-issues">${issues
        .map(
          (issue) =>
            `<li><code>${escapeHtml(issue.code)}</code> <span class="pg-path">${escapeHtml(issue.path)}</span><br />${escapeHtml(issue.message)}</li>`,
        )
        .join('')}</ul>`;
  };

  const load = (value: unknown): void => {
    textarea.value = pretty(value);
    update();
  };

  textarea.addEventListener('input', update);
  version.addEventListener('change', update);
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-sample]')) {
    button.addEventListener('click', () => {
      const sample = SAMPLES[Number(button.dataset['sample'])];
      if (sample) load(sample.make());
    });
  }
  root.addEventListener('playground:load', () => {
    load(base());
  });
  load(base());
  return root;
}

function status(tone: 'good' | 'bad', title: string, text: string): string {
  return `<div class="status status-${tone === 'good' ? 'ok' : 'bad'}"><span class="dot"></span><div><strong>${escapeHtml(title)}</strong><p>${text}</p></div></div>`;
}

function looksLikeDraft(value: unknown): value is DraftInvoice {
  return typeof value === 'object' && value !== null && 'FatturaElettronicaBody' in value;
}

/** Calculates what is missing, but leaves malformed input alone so the validator can describe it. */
function safeComplete(draft: DraftInvoice): unknown {
  try {
    return completeInvoice(draft);
  } catch {
    return draft;
  }
}
