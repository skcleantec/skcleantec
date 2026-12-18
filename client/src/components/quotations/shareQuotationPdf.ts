import { createQuotationPdfShareLink, downloadQuotationPdf } from '../../api/quotations';
import { createTeamQuotationPdfShareLink, downloadTeamQuotationPdf } from '../../api/teamQuotations';
import { sharePdfBlob, type SharePdfResult } from '../../utils/sharePdfFile';

/**
 * 견적서 PDF 를 공유 창(카카오톡 등)으로 보낸다 — 견적 목록·견적서 화면이 같이 쓴다.
 * 결과에 따라 사용자에게 알릴 말이 있으면 돌려준다(없으면 null).
 */
export async function shareQuotationPdf(params: {
  token: string;
  quotationId: string;
  quoteNumber: string | null;
  apiScope?: 'admin' | 'team';
  /** 이미 받아 둔 PDF 가 있으면 다시 받지 않는다 */
  blob?: Blob | null;
}): Promise<{ result: SharePdfResult; notice: string | null }> {
  const { token, quotationId, quoteNumber } = params;
  const team = params.apiScope === 'team';
  const blob = params.blob ?? (team ? await downloadTeamQuotationPdf(token, quotationId) : await downloadQuotationPdf(token, quotationId));
  const result = await sharePdfBlob({
    blob,
    filename: `견적서_${quoteNumber ?? quotationId}.pdf`,
    title: `견적서${quoteNumber ? ` ${quoteNumber}` : ''}`,
    getShareLink: () =>
      team ? createTeamQuotationPdfShareLink(token, quotationId) : createQuotationPdfShareLink(token, quotationId),
  });
  const notice =
    result === 'need_app_update'
      ? '어플을 최신 버전으로 업데이트하면 PDF를 카카오톡 등으로 바로 보낼 수 있어요.'
      : result === 'downloaded'
        ? 'PDF를 저장했어요. 카카오톡 대화창에 파일을 끌어다 놓아 보내 주세요.'
        : null;
  return { result, notice };
}
