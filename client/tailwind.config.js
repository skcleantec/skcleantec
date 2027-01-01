/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Pretendard Variable"',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          '"Apple SD Gothic Neo"',
          '"Noto Sans KR"',
          '"Malgun Gothic"',
          'sans-serif',
        ],
      },
      /** 디자인 규칙 v3 (docs/design/ui-rules.md) — 바탕·입력칸·선택 트랙 */
      colors: {
        /** 회색 두 벌 — 값은 src/styles/brandAdmin.css 변수 한 곳에서 (관리자 화면은 남색 섞인 회색) */
        slate: {
          50: 'rgb(var(--c-slate-50) / <alpha-value>)',
          100: 'rgb(var(--c-slate-100) / <alpha-value>)',
          200: 'rgb(var(--c-slate-200) / <alpha-value>)',
          300: 'rgb(var(--c-slate-300) / <alpha-value>)',
          400: 'rgb(var(--c-slate-400) / <alpha-value>)',
          500: 'rgb(var(--c-slate-500) / <alpha-value>)',
          600: 'rgb(var(--c-slate-600) / <alpha-value>)',
          700: 'rgb(var(--c-slate-700) / <alpha-value>)',
          800: 'rgb(var(--c-slate-800) / <alpha-value>)',
          900: 'rgb(var(--c-slate-900) / <alpha-value>)',
          950: 'rgb(var(--c-slate-950) / <alpha-value>)',
        },
        gray: {
          50: 'rgb(var(--c-gray-50) / <alpha-value>)',
          100: 'rgb(var(--c-gray-100) / <alpha-value>)',
          200: 'rgb(var(--c-gray-200) / <alpha-value>)',
          300: 'rgb(var(--c-gray-300) / <alpha-value>)',
          400: 'rgb(var(--c-gray-400) / <alpha-value>)',
          500: 'rgb(var(--c-gray-500) / <alpha-value>)',
          600: 'rgb(var(--c-gray-600) / <alpha-value>)',
          700: 'rgb(var(--c-gray-700) / <alpha-value>)',
          800: 'rgb(var(--c-gray-800) / <alpha-value>)',
          900: 'rgb(var(--c-gray-900) / <alpha-value>)',
          950: 'rgb(var(--c-gray-950) / <alpha-value>)',
        },
        /** 보라·남보라 — 관리자 안쪽 화면(html[data-brand-calm])에서만 파랑·남색으로 바뀐다 */
        violet: {
          50: 'rgb(var(--c-violet-50) / <alpha-value>)',
          100: 'rgb(var(--c-violet-100) / <alpha-value>)',
          200: 'rgb(var(--c-violet-200) / <alpha-value>)',
          300: 'rgb(var(--c-violet-300) / <alpha-value>)',
          400: 'rgb(var(--c-violet-400) / <alpha-value>)',
          500: 'rgb(var(--c-violet-500) / <alpha-value>)',
          600: 'rgb(var(--c-violet-600) / <alpha-value>)',
          700: 'rgb(var(--c-violet-700) / <alpha-value>)',
          800: 'rgb(var(--c-violet-800) / <alpha-value>)',
          900: 'rgb(var(--c-violet-900) / <alpha-value>)',
          950: 'rgb(var(--c-violet-950) / <alpha-value>)',
        },
        indigo: {
          50: 'rgb(var(--c-indigo-50) / <alpha-value>)',
          100: 'rgb(var(--c-indigo-100) / <alpha-value>)',
          200: 'rgb(var(--c-indigo-200) / <alpha-value>)',
          300: 'rgb(var(--c-indigo-300) / <alpha-value>)',
          400: 'rgb(var(--c-indigo-400) / <alpha-value>)',
          500: 'rgb(var(--c-indigo-500) / <alpha-value>)',
          600: 'rgb(var(--c-indigo-600) / <alpha-value>)',
          700: 'rgb(var(--c-indigo-700) / <alpha-value>)',
          800: 'rgb(var(--c-indigo-800) / <alpha-value>)',
          900: 'rgb(var(--c-indigo-900) / <alpha-value>)',
          950: 'rgb(var(--c-indigo-950) / <alpha-value>)',
        },
        canvas: '#F1F4F9',
        field: '#F4F6FA',
        track: '#EEF1F6',
        /** 간편 화면 — 앱 아이콘(파랑 바탕·흰 글자·남색 입체)에서 뽑은 색 */
        easy: {
          blue: '#058CF9',
          navy: '#04194A',
          sky: '#EAF5FF',
          tint: '#E3F1FF',
          pick: '#BFE0FF',
          pick2: '#D3EAFF',
          line: '#E3EDF8',
          sub: '#44557A',
          link: '#0563C1',
          warn: '#B93A06',
          off: '#DDE4EE',
        },
      },
      /** 디자인 규칙 v3 — 카드는 테두리 대신 그림자, 하단 고정 실행줄 */
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.06)',
        bar: '0 -1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.12)',
        thumb: '0 1px 2px rgba(15,23,42,0.12), 0 1px 1px rgba(15,23,42,0.04)',
      },
      fontSize: {
        /** Tailwind xs/sm — fluid 스케일과 동일 +1px (12→13, 14→15) */
        xs: ['0.8125rem', { lineHeight: '1.25' }],
        sm: ['0.9375rem', { lineHeight: '1.35' }],
        /** 좁은 화면에서 줄바꿈·깨짐 완화 — vw로 뷰포트에 맞춤 (+1px) */
        'fluid-2xs': ['clamp(0.6875rem, 0.4025rem + 0.75vw, 0.75rem)', { lineHeight: '1.2' }],
        'fluid-xs': ['clamp(0.75rem, 0.4625rem + 0.9vw, 0.8125rem)', { lineHeight: '1.25' }],
        'fluid-sm': ['clamp(0.8125rem, 0.5125rem + 1.1vw, 0.9375rem)', { lineHeight: '1.35' }],
        'fluid-base': ['clamp(0.9375rem, 0.6125rem + 1.2vw, 1.0625rem)', { lineHeight: '1.45' }],
        'fluid-lg': ['clamp(1.125rem, 0.8425rem + 1vw, 1.3125rem)', { lineHeight: '1.35' }],
        'fluid-xl': ['clamp(1.1875rem, 0.9125rem + 1.25vw, 1.5625rem)', { lineHeight: '1.35' }],
        'fluid-2xl': ['clamp(1.3125rem, 1.0125rem + 1.5vw, 1.6875rem)', { lineHeight: '1.25' }],
        /** 7열 그리드 캘린더 — 창이 좁아질 때 vw만으로는 부족해 vmin으로 가로·세로 동시 반응 (+1px) */
        'calendar-3xs': ['clamp(0.4375rem, 0.05rem + 1.55vmin, 0.5625rem)', { lineHeight: '1.05' }],
        'calendar-2xs': ['clamp(0.5625rem, 0.1825rem + 2.4vmin, 0.75rem)', { lineHeight: '1.15' }],
        'calendar-xs': ['clamp(0.625rem, 0.2825rem + 2.9vmin, 0.8125rem)', { lineHeight: '1.2' }],
      },
      keyframes: {
        loginTitleShimmer: {
          '0%': { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0% 50%' },
        },
        /** 왕복 sheen — linear 리셋 없이 alternate 로 부드럽게 */
        loginTitleSheen: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '100% 50%' },
        },
        /** 은빛 하이라이트 — 짧은 간격으로 은은하게 반짝 */
        loginSilverSparkle: {
          '0%, 100%': { opacity: '0.3' },
          '20%': { opacity: '0.5' },
          '45%': { opacity: '0.38' },
          '70%': { opacity: '0.58' },
        },
        loginMistDrift: {
          '0%, 100%': { transform: 'translate(-50%, -50%) translateX(-6%) scale(1)' },
          '50%': { transform: 'translate(-50%, -50%) translateX(6%) scale(1.06)' },
        },
        loginSublineShine: {
          '0%, 100%': { opacity: '0.45' },
          '50%': { opacity: '1' },
        },
        loginLineGrow: {
          '0%, 100%': { transform: 'scaleX(0.55)', opacity: '0.35' },
          '50%': { transform: 'scaleX(1)', opacity: '1' },
        },
        loginBrandGlow: {
          '0%, 100%': { opacity: '0.35', transform: 'scale(0.92)' },
          '50%': { opacity: '0.7', transform: 'scale(1.05)' },
        },
        loginLogoGlow: {
          '0%, 100%': { opacity: '0.45', transform: 'scale(0.96)' },
          '50%': { opacity: '0.9', transform: 'scale(1.04)' },
        },
        staffIdCardShine: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '200% 50%' },
        },
        staffIdCardVignette: {
          '0%, 100%': { opacity: '0.5' },
          '50%': { opacity: '0.85' },
        },
        honorificCertBlink: {
          '0%, 100%': { opacity: '1', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.85), 0 0 0 0 rgba(180, 83, 9, 0)' },
          '50%': {
            opacity: '0.72',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.75), 0 0 10px 1px rgba(217, 119, 6, 0.22)',
          },
        },
        quickPasteScanLineMove: {
          '0%': { top: '0%' },
          '100%': { top: 'calc(100% - 3px)' },
        },
        quickPasteScanGlow: {
          '0%, 100%': { opacity: '0.35' },
          '50%': { opacity: '0.85' },
        },
        quickPasteReveal: {
          from: { opacity: '0', transform: 'translateY(14px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        quickPasteAiBtnShimmer: {
          '0%': { transform: 'translateX(-120%) skewX(-12deg)' },
          '100%': { transform: 'translateX(220%) skewX(-12deg)' },
        },
        quickPasteOobeIn: {
          from: { opacity: '0', transform: 'translateY(18px) scale(0.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        quickPasteOobeOut: {
          from: { opacity: '1', transform: 'translateY(0) scale(1)' },
          to: { opacity: '0', transform: 'translateY(-16px) scale(0.98)' },
        },
        quickPasteFieldSettle: {
          from: { opacity: '1', transform: 'translateY(0) scale(1)' },
          to: { opacity: '0', transform: 'translateY(-72px) scale(0.82)' },
        },
        quickPasteStackIn: {
          from: { opacity: '0', transform: 'translateY(-10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'login-title-shimmer': 'loginTitleShimmer 5.5s linear infinite',
        'login-title-sheen': 'loginTitleSheen 11s ease-in-out infinite alternate',
        'login-silver-sparkle': 'loginSilverSparkle 5.5s ease-in-out infinite',
        'login-mist-drift': 'loginMistDrift 14s ease-in-out infinite',
        'login-subline-shine': 'loginSublineShine 4.5s ease-in-out infinite',
        'login-line-grow': 'loginLineGrow 5s ease-in-out infinite',
        'login-brand-glow': 'loginBrandGlow 6s ease-in-out infinite',
        'login-logo-glow': 'loginLogoGlow 7s ease-in-out infinite',
        'staff-id-shine': 'staffIdCardShine 4s ease-in-out infinite',
        'staff-id-vignette': 'staffIdCardVignette 6s ease-in-out infinite',
        'honorific-cert-blink': 'honorificCertBlink 1.45s ease-in-out infinite',
        'quick-paste-scan-line': 'quickPasteScanLineMove 2.2s ease-in-out infinite alternate',
        'quick-paste-scan-glow': 'quickPasteScanGlow 2.2s ease-in-out infinite',
        'quick-paste-reveal': 'quickPasteReveal 0.5s ease-out both',
        'quick-paste-ai-btn-shimmer': 'quickPasteAiBtnShimmer 2.8s ease-in-out infinite',
        'quick-paste-oobe-in': 'quickPasteOobeIn 0.85s ease-out both',
        'quick-paste-oobe-out': 'quickPasteOobeOut 0.48s ease-in both',
        'quick-paste-field-settle': 'quickPasteFieldSettle 0.72s ease-in both',
        'quick-paste-stack-in': 'quickPasteStackIn 0.55s ease-out both',
      },
    },
  },
  plugins: [],
}

