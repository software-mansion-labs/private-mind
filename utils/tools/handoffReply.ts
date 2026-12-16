import type { Handoff } from './chatTools';

const HANDOFF_REPLY: Record<string, Record<Handoff, string>> = {
  en: {
    message:
      'The message is ready in your messaging app. Tap Send there to send it.',
    email: 'The email is ready in your mail app. Tap Send there to send it.',
    call: 'The number is ready in your phone app. Tap Call there to start the call.',
    calendar:
      'The event is open in your calendar app. Save it there to add it.',
  },
  pl: {
    message: 'Wiadomość czeka w aplikacji do SMS-ów. Wyślij ją stamtąd.',
    email: 'Mail czeka w aplikacji pocztowej. Wyślij go stamtąd.',
    call: 'Numer czeka w aplikacji Telefon. Połączenie zaczniesz stamtąd.',
    calendar:
      'Wydarzenie jest otwarte w kalendarzu. Zapisz je tam, żeby je dodać.',
  },
  de: {
    message:
      'Die Nachricht wartet in deiner Nachrichten-App. Tippe dort auf Senden.',
    email: 'Die E-Mail wartet in deiner Mail-App. Tippe dort auf Senden.',
    call: 'Die Nummer wartet in deiner Telefon-App. Starte den Anruf dort.',
    calendar: 'Der Termin ist in deinem Kalender geöffnet. Speichere ihn dort.',
  },
  es: {
    message: 'El mensaje está listo en tu app de mensajes. Envíalo desde allí.',
    email: 'El correo está listo en tu app de correo. Envíalo desde allí.',
    call: 'El número está listo en la app Teléfono. Inicia la llamada desde allí.',
    calendar:
      'El evento está abierto en tu calendario. Guárdalo allí para añadirlo.',
  },
  fr: {
    message:
      'Le message est prêt dans ton app de messagerie. Envoie-le depuis là.',
    email: 'L’e-mail est prêt dans ton app de mail. Envoie-le depuis là.',
    call: 'Le numéro est prêt dans l’app Téléphone. Lance l’appel depuis là.',
    calendar:
      'L’événement est ouvert dans ton calendrier. Enregistre-le là-bas.',
  },
  hi: {
    message: 'संदेश आपके मैसेज ऐप में तैयार है। उसे वहीं से भेजें।',
    email: 'ईमेल आपके मेल ऐप में तैयार है। उसे वहीं से भेजें।',
    call: 'नंबर आपके फ़ोन ऐप में तैयार है। कॉल वहीं से शुरू करें।',
    calendar:
      'इवेंट आपके कैलेंडर में खुला है। जोड़ने के लिए उसे वहीं सेव करें।',
  },
};

export const handoffReplyIn = (
  languageCode: string | undefined,
  handoffs: Handoff[]
): string | undefined => {
  const replies = HANDOFF_REPLY[languageCode ?? ''];
  if (!replies || handoffs.length === 0) return undefined;
  return [...new Set(handoffs)].map((handoff) => replies[handoff]).join('\n');
};
