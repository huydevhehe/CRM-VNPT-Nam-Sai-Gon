"use client";

import { useEffect, useState } from "react";
import { getChannelGroups } from "@/lib/api/channel-groups.api";
import { LEAD_CHANNELS } from "@/lib/crm/constants/org.constants";

/**
 * Danh sách tên "Kênh phát triển" đang active, lấy từ Danh mục kênh (Admin tự
 * thêm/bớt). Dùng `LEAD_CHANNELS` làm giá trị tạm trong lúc tải để UI không
 * trống/giật — API trả về thì thay bằng danh sách thật.
 */
export function useChannelGroups(): readonly string[] {
  const [channels, setChannels] = useState<readonly string[]>(LEAD_CHANNELS);

  useEffect(() => {
    let isMounted = true;
    getChannelGroups()
      .then((data) => {
        if (isMounted && data.length > 0) setChannels(data.map((c) => c.name));
      })
      .catch(() => {
        // Giữ nguyên LEAD_CHANNELS làm phương án dự phòng nếu API lỗi.
      });
    return () => {
      isMounted = false;
    };
  }, []);

  return channels;
}
