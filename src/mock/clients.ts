/** Numbers Australia sets aside for fiction, so a tap never reaches a real person. None is also used for a stylist. */
const MOBILES = [
  '0491 572 665', '0491 572 983', '0491 573 770', '0491 573 087', '0491 574 118', '0491 574 632',
  '0491 575 254', '0491 575 789', '0491 576 398', '0491 576 801', '0491 577 426', '0491 577 644',
  '0491 578 957', '0491 578 148', '0491 578 888', '0491 579 212', '0491 579 760', '0491 579 455',
];

/** A sample client's mobile and email. The same name always gets the same ones. */
export function clientContact(name: string): { mobile: string; email: string } {
  const sum = [...name].reduce((total, letter) => (total * 31 + letter.charCodeAt(0)) % 9973, 7);
  return {
    mobile: MOBILES[sum % MOBILES.length]!,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@client.example`,
  };
}
