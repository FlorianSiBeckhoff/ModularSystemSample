// FormatTimespan - shows a PLC TIME as short text, e.g. 'PT2.66S' -> '2.66 s', 'PT1M30S' -> '1:30 min'.
// Use in a binding:  %f%TcHmi.Functions.CupLine.FormatTimespan(%s%ADS.PLC1.Hmi.Line::CycleTime%/s%)%/f%
(function (TcHmi) {
    'use strict';
    function FormatTimespan(value) {
        if (typeof value !== 'string') return '';
        const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
        if (!m) return value;
        const seconds = (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
        if (seconds < 60) return seconds.toFixed(2) + ' s';
        const min = Math.floor(seconds / 60), sec = Math.round(seconds % 60);
        return min + ':' + String(sec).padStart(2, '0') + ' min';
    }
    TcHmi.Functions.registerFunctionEx('FormatTimespan', 'TcHmi.Functions.CupLine', FormatTimespan);
})(TcHmi);
