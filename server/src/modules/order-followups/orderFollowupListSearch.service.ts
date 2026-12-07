import { prisma } from '../../lib/prisma.js';
import type { FollowupListSearch } from './orderFollowupListSearch.logic.js';

/** 한 업체의 부재·보류에서 검색어에 맞는 id. 번호는 숫자만 이어 붙여 비교한다. */
export async function followupIdsMatchingListSearch(
  tenantId: string,
  search: FollowupListSearch,
): Promise<string[]> {
  const needle = search.text.toLowerCase();
  const phoneDigits = search.phoneDigits ?? '';
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM order_followups
    WHERE tenant_id = ${tenantId}
      AND (
        strpos(lower(regexp_replace(customer_name, '\\s+', '', 'g')), ${needle}) > 0
        OR strpos(lower(regexp_replace(COALESCE(nickname, ''), '\\s+', '', 'g')), ${needle}) > 0
        OR (
          ${phoneDigits} <> ''
          AND (
            strpos(regexp_replace(customer_phone, '\\D', '', 'g'), ${phoneDigits}) > 0
            OR strpos(regexp_replace(COALESCE(customer_phone_2, ''), '\\D', '', 'g'), ${phoneDigits}) > 0
          )
        )
      )
  `;
  return rows.map((row) => row.id);
}
