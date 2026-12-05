export function amountInWordsINR(paise: number): string {
  const negative = paise < 0;
  const absPaise = Math.abs(Math.round(paise));
  const rupees = Math.floor(absPaise / 100);
  const p = absPaise % 100;

  if (rupees === 0 && p === 0) {
    return 'Rupees Zero Only';
  }

  const words = rupees > 0 ? convertToWords(rupees) : '';
  let result = words ? `Rupees ${words}` : 'Rupees Zero';
  if (p > 0) {
    const pWords = convertToWords(p);
    result += ` and ${pWords} Paise`;
  }
  return `${negative ? 'Minus ' : ''}${result} Only`;
}

function convertToWords(n: number): string {
  if (n === 0) return '';

  const units = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  if (n < 20) {
    return units[n];
  }
  if (n < 100) {
    return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? '-' + units[n % 10] : '');
  }
  if (n < 1000) {
    return units[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + convertToWords(n % 100) : '');
  }
  if (n < 100000) {
    const thousand = Math.floor(n / 1000);
    const remainder = n % 1000;
    return convertToWords(thousand) + ' Thousand' + (remainder !== 0 ? ' ' + convertToWords(remainder) : '');
  }
  if (n < 10000000) {
    const lakh = Math.floor(n / 100000);
    const remainder = n % 100000;
    return convertToWords(lakh) + ' Lakh' + (remainder !== 0 ? ' ' + convertToWords(remainder) : '');
  }
  const crore = Math.floor(n / 10000000);
  const remainder = n % 10000000;
  return convertToWords(crore) + ' Crore' + (remainder !== 0 ? ' ' + convertToWords(remainder) : '');
}

