import {useMemo, useState, type MouseEvent} from 'react';
import {MessageCircle, Wrench} from 'lucide-react';
import {buildCatalogWhatsAppUrl} from '../utils/catalogPrint';

const SERVICE_TYPES = [
  'Pantalla / Módulo',
  'Cambio de batería',
  'Pin de carga',
  'No enciende',
  'Mojado / Limpieza',
  'Otro servicio',
] as const;

interface RepairQuoteFormProps {
  storeName: string;
  contact: string;
  id?: string;
}

export function RepairQuoteForm({storeName, contact, id}: RepairQuoteFormProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [issueType, setIssueType] = useState<string>(SERVICE_TYPES[0]);
  const [details, setDetails] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const formattedMessage = useMemo(() => {
    const lines = [
      `Hola ${storeName}! Quiero solicitar una cotización de reparación:`,
      `• Equipo: ${deviceModel.trim() || '(sin especificar)'}`,
      `• Servicio / Falla: ${issueType}`,
    ];
    if (customerName.trim()) {
      lines.push(`• Nombre: ${customerName.trim()}`);
    }
    if (customerPhone.trim()) {
      lines.push(`• Teléfono de contacto: ${customerPhone.trim()}`);
    }
    if (details.trim()) {
      lines.push(`• Detalle: ${details.trim()}`);
    }
    return lines.join('\n');
  }, [storeName, deviceModel, issueType, customerName, customerPhone, details]);

  const isReady = deviceModel.trim().length > 0 && customerName.trim().length > 0;
  const whatsappHref = buildCatalogWhatsAppUrl(contact, formattedMessage);

  const handleSendClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!customerName.trim() || !deviceModel.trim()) {
      e.preventDefault();
      setValidationError(
        'Ingresá tu nombre y el modelo del equipo para enviar la cotización.',
      );
      return;
    }
    setValidationError(null);
  };

  return (
    <section
      id={id}
      aria-labelledby="repair-quote-heading"
      className="bg-white/88 backdrop-blur-md rounded-2xl border border-slate-200/85 p-4 sm:p-8 space-y-5 sm:space-y-6 min-w-0 overflow-hidden"
    >
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-4 sm:pb-5 border-b border-slate-100 min-w-0">
        <div className="space-y-1.5 max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-teal-700">
            <Wrench className="w-4 h-4 shrink-0" />
            <span>Servicio Técnico</span>
          </div>
          <h2
            id="repair-quote-heading"
            className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 break-words"
          >
            Solicitar cotización de reparación
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed break-words">
            Indicanos qué equipo necesitás reparar y cuál es la falla. Te respondemos por WhatsApp con el presupuesto estimado y demora.
          </p>
        </div>
      </div>

      {/* Interactive fault selector */}
      <div className="space-y-2 min-w-0">
        <span className="block text-xs font-semibold text-slate-700">
          ¿Qué problema presenta el equipo?
        </span>
        <div className="flex flex-wrap gap-2 min-w-0">
          {SERVICE_TYPES.map((type) => {
            const active = issueType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setIssueType(type)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors max-w-full text-left cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {type}
              </button>
            );
          })}
        </div>
      </div>

      {/* Form inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
        <div className="min-w-0">
          <label
            htmlFor="quote-customer-name"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Tu nombre *
          </label>
          <input
            id="quote-customer-name"
            type="text"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value);
              if (validationError) setValidationError(null);
            }}
            maxLength={100}
            placeholder="Ej. Lucas Gómez"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/90 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="quote-device-model"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Equipo / Marca y modelo *
          </label>
          <input
            id="quote-device-model"
            type="text"
            value={deviceModel}
            onChange={(e) => {
              setDeviceModel(e.target.value);
              if (validationError) setValidationError(null);
            }}
            maxLength={120}
            placeholder="Ej. iPhone 13, Samsung A54, Notebook Lenovo"
            className="w-full min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/90 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="quote-customer-phone"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Tu WhatsApp / Teléfono (opcional)
          </label>
          <input
            id="quote-customer-phone"
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            maxLength={40}
            placeholder="Ej. 381 555 1234"
            className="w-full min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/90 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="quote-details"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Detalle adicional (opcional)
          </label>
          <input
            id="quote-details"
            type="text"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={240}
            placeholder="Ej. Se golpeó la pantalla, no da imagen pero vibra"
            className="w-full min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/90 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>
      </div>

      {validationError && (
        <p role="alert" className="text-xs font-semibold text-red-700 break-words">
          {validationError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 min-w-0">
        <p className="text-xs text-slate-500 min-w-0 break-words">
          Sin compromiso · Diagnóstico y presupuesto directo con el taller.
        </p>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleSendClick}
          className={`inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors w-full sm:w-auto sm:whitespace-nowrap text-center shrink-0 ${
            isReady
              ? 'bg-teal-700 hover:bg-teal-800 text-white'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          }`}
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>Enviar cotización por WhatsApp</span>
        </a>
      </div>
    </section>
  );
}
