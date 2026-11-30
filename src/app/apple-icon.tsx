import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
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
        }}
      >
        <div style={{ fontSize: 24, marginBottom: 2, display: 'flex' }}>🎓</div>
        <div
          style={{
            fontSize: 52,
            fontWeight: 900,
            color: '#ffffff',
            letterSpacing: '-2px',
            lineHeight: 1,
            display: 'flex',
          }}
        >
          GCE
        </div>
        <div
          style={{
            marginTop: 6,
            padding: '3px 14px',
            backgroundColor: '#f59e0b',
            color: '#022c22',
            fontSize: 20,
            fontWeight: 900,
            borderRadius: '999px',
            letterSpacing: '2px',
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
