'use strict';
// Álgebra lineal mínima: resolver sistemas simétricos definidos positivos (Cholesky) y diagonal de la inversa.
function cholesky(A, n) {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      if (i === j) L[i * n + i] = Math.sqrt(Math.max(s, 1e-12));
      else L[i * n + j] = s / L[j * n + j];
    }
  }
  return L;
}
function cholSolve(L, n, b) {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}
// diagonal de A^-1 a partir de Cholesky (columna a columna)
function invDiag(L, n, idx) {
  const out = {};
  for (const i of idx) {
    const e = new Float64Array(n); e[i] = 1;
    const x = cholSolve(L, n, e); out[i] = x[i];
  }
  return out;
}
module.exports = { cholesky, cholSolve, invDiag };
