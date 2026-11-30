import { ImageResponse } from 'next/og';

export const size = { width: 512, height: 512 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #064e3b 0%, #022c22 100%)',
          borderRadius: '112px',
          border: '14px solid #f59e0b',
        }}
      >
        <div
          style={{
            fontSize: 54,
            marginBottom: 8,
            display: 'flex',
          }}
        >
          🎓
        </div>
        <div
          style={{
            fontSize: 138,
            fontWeight: 900,
            color: '#ffffff',
            letterSpacing: '-4px',
            lineHeight: 1,
            display: 'flex',
          }}
        >
          GCE
        </div>
        <div
          style={{
            marginTop: 14,
            padding: '8px 34px',
            backgroundColor: '#f59e0b',
            color: '#022c22',
            fontSize: 52,
            fontWeight: 900,
            borderRadius: '999px',
            letterSpacing: '4px',
            display: 'flex',
          }}
        >
          PASS
        </div>
      </div>
    ),
    { ...size }
  );
}
