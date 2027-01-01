import { dialable, mailHref, smsHref } from '../lib/share';
import { clientContact } from '../mock/clients';
import { useStore } from '../mock/store';
import { Icons } from './Icons';

/** Call, text or email a client in the device's own apps. The message is a start they can edit before sending. */
export function ContactActions({ name, message, compact = false }: { name: string; /** What to say after the greeting. */ message: string; /** Icons only, for tight rows. */ compact?: boolean }) {
  const { activeSalon } = useStore();
  const { mobile, email } = clientContact(name);
  const number = dialable(mobile) ?? '';
  const salon = activeSalon?.name ?? 'the salon';
  const text = `Hi ${name.split(' ')[0]}, it’s ${salon}. ${message}`;
  const ways = [
    { label: 'Call', href: `tel:${number}`, Icon: Icons.phone },
    { label: 'Text', href: smsHref(number, text), Icon: Icons.message },
    { label: 'Email', href: mailHref(email, `A note from ${salon}`, text), Icon: Icons.mail },
  ];

  return (
    <div className={`contact ${compact ? 'compact' : ''}`}>
      <div className="contact-ways">
        {ways.map(({ label, href, Icon }) => (
          <a key={label} href={href} aria-label={`${label} ${name}`}>
            <Icon size={18} />
            {compact ? null : label}
          </a>
        ))}
      </div>
    </div>
  );
}
