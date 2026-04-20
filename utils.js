function cleanNumber(rawNumber) {
    if (!rawNumber) return null;
    
    // Convert to string
    let numStr = String(rawNumber);
    // Remove all non-digits
    let digits = numStr.replace(/\D/g, '');
    
    if (digits.length === 0) return null;

    // If it starts with 0, remove the 0 and add 91 (India country code)
    if (digits.startsWith('0')) {
        digits = '91' + digits.substring(1);
    } else if (digits.length === 10) {
        // If it's a 10 digit number without 0, add 91
        digits = '91' + digits;
    }
    
    // Check if the resulting digits look somewhat valid (around 12 digits for India)
    if (digits.length > 8 && digits.length < 15) {
        return digits + '@c.us';
    }
    
    return null;
}

module.exports = {
    cleanNumber
};
