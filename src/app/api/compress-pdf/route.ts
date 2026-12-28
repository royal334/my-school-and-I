import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { CompressPdfError, compress } from 'compress-pdf';
import { createClient } from '@/utils/supabase/server';
import {
  MAX_FILE_SIZE,
  MAX_PDF_SOURCE_BYTES,
} from '@/utils/constants/constants';

// Ghostscript is a native binary, so this route must run on Node.js.
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PDF_SOURCE_BYTES) {
    return NextResponse.json(
      { error: `PDF must be ${MAX_PDF_SOURCE_BYTES / (1024 * 1024)}MB or smaller before compression.` },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) {
    return NextResponse.json(
      { error: 'The selected PDF is empty.' },
      { status: 400 },
    );
  }
  if (bytes.length > MAX_PDF_SOURCE_BYTES) {
    return NextResponse.json(
      { error: `PDF must be ${MAX_PDF_SOURCE_BYTES / (1024 * 1024)}MB or smaller before compression.` },
      { status: 413 },
    );
  }

  const header = new TextDecoder('ascii').decode(bytes.subarray(0, 5));
  if (header !== '%PDF-') {
    return NextResponse.json({ error: 'Only PDF files are allowed.' }, { status: 400 });
  }

  const targetHeader = request.headers.get('x-target-size');
  const requestedTarget = Number(targetHeader);
  const targetSize =
    targetHeader && Number.isFinite(requestedTarget) && requestedTarget > 0
      ? Math.min(requestedTarget, MAX_FILE_SIZE)
      : MAX_FILE_SIZE;

  try {
    const compressed = await compress(bytes, {
      // `auto` relies on -dPDFINFO, which is not supported by every Ghostscript build.
      // `targetSize` steps through milder quality/DPI settings until the PDF fits.
      resolution: 'ebook',
      targetSize,
      returnOriginalIfLarger: true,
      signal: request.signal,
      timeout: 55_000,
    });

    return new NextResponse(new Uint8Array(compressed), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline',
        'Cache-Control': 'no-store',
        'X-Original-Size': String(compressed.originalSize),
        'X-Compressed-Size': String(compressed.compressedSize),
      },
    });
  } catch (error) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    console.error('PDF compression failed:', error);
    const message =
      error instanceof CompressPdfError
        ? 'Could not compress this PDF. Try a smaller or simpler file.'
        : 'Could not compress this PDF. Please try again.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
