import type { CompilerLanguage } from '../types';

export interface LanguageMeta {
  id: CompilerLanguage;
  label: string;
  shortLabel: string;
  extension: string;
  versionHint: string;
  accentHex: string;
}

export const LANGUAGES: LanguageMeta[] = [
  { id: 'python', label: 'Python', shortLabel: 'PY', extension: 'py', versionHint: 'Python 3.11', accentHex: '#00e5ff' },
  { id: 'cpp', label: 'C++', shortLabel: 'C++', extension: 'cpp', versionHint: 'g++ C++20', accentHex: '#8b5cf6' },
  { id: 'c', label: 'C', shortLabel: 'C', extension: 'c', versionHint: 'gcc C11', accentHex: '#38bdf8' },
  { id: 'java', label: 'Java', shortLabel: 'JAVA', extension: 'java', versionHint: 'JDK Sandbox', accentHex: '#f59e0b' },
  { id: 'javascript', label: 'JavaScript', shortLabel: 'JS', extension: 'js', versionHint: 'Node 22', accentHex: '#10b981' },
  { id: 'typescript', label: 'TypeScript', shortLabel: 'TS', extension: 'ts', versionHint: 'tsx', accentHex: '#60a5fa' },
];

export type PresetKey = 'hello' | 'fibonacci' | 'quicksort' | 'primes';

export const PRESET_LABELS: { key: PresetKey; label: string }[] = [
  { key: 'hello', label: 'Particle Sim' },
  { key: 'fibonacci', label: 'Fibonacci' },
  { key: 'quicksort', label: 'QuickSort' },
  { key: 'primes', label: 'Prime Sieve' },
];

export const CODE_TEMPLATES: Record<CompilerLanguage, Record<PresetKey, string>> = {
  python: {
    hello: `import math

def step_orbit(angle, radius=1.0, angular_vel=0.45):
    next_angle = angle + angular_vel
    x = radius * math.cos(next_angle)
    z = radius * math.sin(next_angle)
    return next_angle, (round(x, 4), round(z, 4))

angle = 0.0
print("Kinetic orbit trajectory (steps 1..6):")
for tick in range(1, 7):
    angle, pos = step_orbit(angle, radius=2.5 + tick * 0.2)
    print(f"  t={tick}  pos={pos}  theta={angle:.2f} rad")
`,
    fibonacci: `def fibonacci(n: int) -> list[int]:
    seq = [0, 1]
    for _ in range(2, n):
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

values = fibonacci(14)
print("Fibonacci (14 terms):", values)
print("Golden ratio estimate:", round(values[-1] / values[-2], 6))
`,
    quicksort: `def quicksort(arr):
    if len(arr) <= 1:
        return arr
    pivot = arr[len(arr) // 2]
    left = [x for x in arr if x < pivot]
    mid = [x for x in arr if x == pivot]
    right = [x for x in arr if x > pivot]
    return quicksort(left) + mid + quicksort(right)

sample = [42, 7, 19, 88, 3, 56, 21, 9, 73, 14]
print("Input :", sample)
print("Sorted:", quicksort(sample))
`,
    primes: `def sieve(limit: int) -> list[int]:
    is_prime = [True] * (limit + 1)
    is_prime[0] = is_prime[1] = False
    for p in range(2, int(limit ** 0.5) + 1):
        if is_prime[p]:
            for mult in range(p * p, limit + 1, p):
                is_prime[mult] = False
    return [i for i, flag in enumerate(is_prime) if flag]

primes = sieve(100)
print(f"Found {len(primes)} primes up to 100:")
print(primes)
`,
  },
  cpp: {
    hello: `#include <iostream>
#include <cmath>
#include <iomanip>

int main() {
    std::cout << "Kinetic orbit trajectory (C++20):\\n";
    double angle = 0.0;
    for (int tick = 1; tick <= 6; ++tick) {
        angle += 0.45;
        double r = 2.5 + tick * 0.2;
        double x = r * std::cos(angle);
        double z = r * std::sin(angle);
        std::cout << std::fixed << std::setprecision(4)
                  << "  t=" << tick << "  x=" << x << "  z=" << z
                  << "  theta=" << std::setprecision(2) << angle << " rad\\n";
    }
    return 0;
}
`,
    fibonacci: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int n = 14;
    std::vector<long long> seq = {0, 1};
    for (int i = 2; i < n; ++i) {
        seq.push_back(seq[i - 1] + seq[i - 2]);
    }
    std::cout << "Fibonacci (" << n << " terms): ";
    for (size_t i = 0; i < seq.size(); ++i) {
        std::cout << seq[i] << (i + 1 < seq.size() ? ", " : "\\n");
    }
    double ratio = static_cast<double>(seq[n - 1]) / seq[n - 2];
    std::cout << "Golden ratio estimate: " << std::fixed << std::setprecision(6) << ratio << "\\n";
    return 0;
}
`,
    quicksort: `#include <iostream>
#include <vector>
#include <algorithm>

void quicksort(std::vector<int>& a, int lo, int hi) {
    if (lo >= hi) return;
    int pivot = a[(lo + hi) / 2];
    int i = lo, j = hi;
    while (i <= j) {
        while (a[i] < pivot) ++i;
        while (a[j] > pivot) --j;
        if (i <= j) std::swap(a[i++], a[j--]);
    }
    quicksort(a, lo, j);
    quicksort(a, i, hi);
}

int main() {
    std::vector<int> data = {42, 7, 19, 88, 3, 56, 21, 9, 73, 14};
    quicksort(data, 0, static_cast<int>(data.size()) - 1);
    std::cout << "Sorted: ";
    for (size_t i = 0; i < data.size(); ++i) {
        std::cout << data[i] << (i + 1 < data.size() ? " " : "\\n");
    }
    return 0;
}
`,
    primes: `#include <iostream>
#include <vector>

int main() {
    const int limit = 100;
    std::vector<bool> prime(limit + 1, true);
    prime[0] = prime[1] = false;
    for (int p = 2; p * p <= limit; ++p) {
        if (prime[p]) {
            for (int m = p * p; m <= limit; m += p) prime[m] = false;
        }
    }
    std::vector<int> out;
    for (int i = 2; i <= limit; ++i) if (prime[i]) out.push_back(i);
    std::cout << "Found " << out.size() << " primes up to " << limit << ":\\n";
    for (size_t i = 0; i < out.size(); ++i) {
        std::cout << out[i] << (i + 1 < out.size() ? " " : "\\n");
    }
    return 0;
}
`,
  },
  c: {
    hello: `#include <stdio.h>
#include <math.h>

int main(void) {
    printf("Kinetic orbit trajectory (C11):\\n");
    double angle = 0.0;
    for (int tick = 1; tick <= 6; ++tick) {
        angle += 0.45;
        double r = 2.5 + tick * 0.2;
        double x = r * cos(angle);
        double z = r * sin(angle);
        printf("  t=%d  x=%7.4f  z=%7.4f  theta=%.2f rad\\n", tick, x, z, angle);
    }
    return 0;
}
`,
    fibonacci: `#include <stdio.h>

int main(void) {
    int n = 14;
    long long a = 0, b = 1;
    printf("Fibonacci (%d terms): ", n);
    for (int i = 0; i < n; ++i) {
        printf("%lld%s", a, (i + 1 < n ? ", " : "\\n"));
        long long next = a + b;
        a = b;
        b = next;
    }
    return 0;
}
`,
    quicksort: `#include <stdio.h>

void swap(int *a, int *b) {
    int t = *a;
    *a = *b;
    *b = t;
}

void quicksort(int arr[], int lo, int hi) {
    if (lo >= hi) return;
    int pivot = arr[(lo + hi) / 2];
    int i = lo, j = hi;
    while (i <= j) {
        while (arr[i] < pivot) i++;
        while (arr[j] > pivot) j--;
        if (i <= j) {
            swap(&arr[i], &arr[j]);
            i++;
            j--;
        }
    }
    quicksort(arr, lo, j);
    quicksort(arr, i, hi);
}

int main(void) {
    int arr[] = {42, 7, 19, 88, 3, 56, 21, 9, 73, 14};
    int n = (int)(sizeof(arr) / sizeof(arr[0]));
    quicksort(arr, 0, n - 1);
    printf("Sorted: ");
    for (int i = 0; i < n; ++i) printf("%d ", arr[i]);
    printf("\\n");
    return 0;
}
`,
    primes: `#include <stdio.h>
#include <stdbool.h>

int main(void) {
    enum { LIMIT = 100 };
    bool is_prime[LIMIT + 1];
    for (int i = 0; i <= LIMIT; ++i) is_prime[i] = i >= 2;
    for (int p = 2; p * p <= LIMIT; ++p) {
        if (is_prime[p]) {
            for (int m = p * p; m <= LIMIT; m += p) is_prime[m] = false;
        }
    }
    int count = 0;
    printf("Primes up to %d:\\n", LIMIT);
    for (int i = 2; i <= LIMIT; ++i) {
        if (is_prime[i]) {
            printf("%d ", i);
            count++;
        }
    }
    printf("\\nTotal: %d\\n", count);
    return 0;
}
`,
  },
  java: {
    hello: `public class Main {
    public static void main(String[] args) {
        System.out.println("Kinetic orbit trajectory (Java):");
        double angle = 0.0;
        for (int tick = 1; tick <= 6; tick++) {
            angle += 0.45;
            double r = 2.5 + tick * 0.2;
            double x = r * Math.cos(angle);
            double z = r * Math.sin(angle);
            System.out.printf("  t=%d  x=%7.4f  z=%7.4f  theta=%.2f rad%n", tick, x, z, angle);
        }
    }
}
`,
    fibonacci: `import java.util.Arrays;

public class Main {
    public static void main(String[] args) {
        int n = 14;
        long[] seq = new long[n];
        seq[0] = 0;
        seq[1] = 1;
        for (int i = 2; i < n; i++) {
            seq[i] = seq[i - 1] + seq[i - 2];
        }
        System.out.println("Fibonacci (" + n + " terms): " + Arrays.toString(seq));
        System.out.printf("Golden ratio estimate: %.6f%n", (double) seq[n - 1] / seq[n - 2]);
    }
}
`,
    quicksort: `import java.util.Arrays;

public class Main {
    static void quicksort(int[] arr, int lo, int hi) {
        if (lo >= hi) return;
        int pivot = arr[(lo + hi) / 2];
        int i = lo, j = hi;
        while (i <= j) {
            while (arr[i] < pivot) i++;
            while (arr[j] > pivot) j--;
            if (i <= j) {
                int tmp = arr[i];
                arr[i] = arr[j];
                arr[j] = tmp;
                i++;
                j--;
            }
        }
        quicksort(arr, lo, j);
        quicksort(arr, i, hi);
    }

    public static void main(String[] args) {
        int[] data = {42, 7, 19, 88, 3, 56, 21, 9, 73, 14};
        quicksort(data, 0, data.length - 1);
        System.out.println("Sorted: " + Arrays.toString(data));
    }
}
`,
    primes: `import java.util.ArrayList;
import java.util.List;

public class Main {
    public static void main(String[] args) {
        int limit = 100;
        boolean[] prime = new boolean[limit + 1];
        for (int i = 2; i <= limit; i++) prime[i] = true;
        for (int p = 2; p * p <= limit; p++) {
            if (prime[p]) {
                for (int m = p * p; m <= limit; m += p) prime[m] = false;
            }
        }
        List<Integer> out = new ArrayList<>();
        for (int i = 2; i <= limit; i++) if (prime[i]) out.add(i);
        System.out.println("Found " + out.size() + " primes up to " + limit + ":");
        System.out.println(out);
    }
}
`,
  },
  javascript: {
    hello: `console.log("Kinetic orbit trajectory (Node.js):");
let angle = 0;
for (let tick = 1; tick <= 6; tick++) {
  angle += 0.45;
  const r = 2.5 + tick * 0.2;
  const x = (r * Math.cos(angle)).toFixed(4);
  const z = (r * Math.sin(angle)).toFixed(4);
  console.log(\`  t=\${tick}  x=\${x}  z=\${z}  theta=\${angle.toFixed(2)} rad\`);
}
`,
    fibonacci: `function fibonacci(n) {
  const seq = [0, 1];
  for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
  return seq.slice(0, n);
}
const out = fibonacci(14);
console.log("Fibonacci (14 terms):", out);
console.log("Golden ratio estimate:", (out.at(-1) / out.at(-2)).toFixed(6));
`,
    quicksort: `const quicksort = (arr) => {
  if (arr.length <= 1) return arr;
  const pivot = arr[Math.floor(arr.length / 2)];
  return [
    ...quicksort(arr.filter((x) => x < pivot)),
    ...arr.filter((x) => x === pivot),
    ...quicksort(arr.filter((x) => x > pivot)),
  ];
};
const sample = [42, 7, 19, 88, 3, 56, 21, 9, 73, 14];
console.log("Sorted:", quicksort(sample));
`,
    primes: `function sieve(limit) {
  const prime = new Array(limit + 1).fill(true);
  prime[0] = prime[1] = false;
  for (let p = 2; p * p <= limit; p++) {
    if (prime[p]) for (let m = p * p; m <= limit; m += p) prime[m] = false;
  }
  return prime.map((v, i) => (v ? i : -1)).filter((v) => v > 0);
}
const primes = sieve(100);
console.log(\`Found \${primes.length} primes up to 100:\`, primes);
`,
  },
  typescript: {
    hello: `interface Vec2 { x: number; z: number }

const stepOrbit = (angle: number, radius: number): { angle: number; pos: Vec2 } => {
  const next = angle + 0.45;
  return {
    angle: next,
    pos: { x: Number((radius * Math.cos(next)).toFixed(4)), z: Number((radius * Math.sin(next)).toFixed(4)) },
  };
};

let angle = 0;
console.log("Kinetic orbit trajectory (TypeScript):");
for (let tick = 1; tick <= 6; tick++) {
  const res = stepOrbit(angle, 2.5 + tick * 0.2);
  angle = res.angle;
  console.log(\`  t=\${tick}  pos=(\${res.pos.x}, \${res.pos.z})  theta=\${angle.toFixed(2)} rad\`);
}
`,
    fibonacci: `function fibonacci(n: number): number[] {
  const seq: number[] = [0, 1];
  for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
  return seq.slice(0, n);
}
const seq = fibonacci(14);
console.log("Fibonacci:", seq);
console.log("Golden ratio:", (seq[seq.length - 1] / seq[seq.length - 2]).toFixed(6));
`,
    quicksort: `function quicksort(arr: number[]): number[] {
  if (arr.length <= 1) return arr;
  const pivot = arr[Math.floor(arr.length / 2)];
  return [
    ...quicksort(arr.filter((n) => n < pivot)),
    ...arr.filter((n) => n === pivot),
    ...quicksort(arr.filter((n) => n > pivot)),
  ];
}
console.log("Sorted:", quicksort([42, 7, 19, 88, 3, 56, 21, 9, 73, 14]));
`,
    primes: `function sieve(limit: number): number[] {
  const flags = Array.from({ length: limit + 1 }, (_, i) => i >= 2);
  for (let p = 2; p * p <= limit; p++) {
    if (flags[p]) for (let m = p * p; m <= limit; m += p) flags[m] = false;
  }
  return flags.reduce<number[]>((acc, ok, i) => (ok ? [...acc, i] : acc), []);
}
const primes = sieve(100);
console.log(\`Primes (\${primes.length}):\`, primes.join(", "));
`,
  },
};
