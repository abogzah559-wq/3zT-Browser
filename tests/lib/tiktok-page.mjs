// A local page built like TikTok's 2026 feed (one set of buttons and one caption drawn over the playing video).
export const TT_PAGE = `<!doctype html><meta charset="utf-8"><title>tt</title><style>body{margin:0;background:#111;color:#fff}button{background:#333;color:#fff}</style>
<div data-e2e="anchoring-player-column" style="position:relative;width:900px;height:700px">
 <article data-e2e="recommend-list-item-container"><section data-e2e="feed-video"><video id=v src="/clip.mp4" muted autoplay loop playsinline style="display:block;width:400px;height:700px;margin:0 auto;object-fit:contain;background:#000"></video></section></article>
 <div data-e2e="anchoring-chrome-host" style="position:absolute;inset:0;pointer-events:none"><div style="pointer-events:auto">
  <div data-e2e="anchoring-engagement-vertical" style="position:absolute;left:20px;bottom:80px;width:48px"><div data-e2e="like-icon"><button>L</button><strong data-e2e="like-count">1</strong></div><div data-e2e="comment-icon"><button>C</button></div><div data-e2e="share-icon"><button>S</button></div></div>
  <div data-e2e="anchoring-description-layer" style="position:absolute;left:80px;right:0;bottom:64px"><a data-e2e="video-author-avatar" href="#">@author</a><div data-e2e="video-desc">a caption</div></div>
  <div data-e2e="anchoring-playback-chrome" style="position:absolute;left:0;right:0;bottom:0;height:60px"></div>
 </div></div>
 <div data-e2e="anchoring-scroll-controls" style="position:absolute;left:20px;top:300px;transform:translateY(-10px)"><div><button data-e2e="feed-navigation-prev">^</button><button data-e2e="feed-navigation-next">v</button></div></div>
</div>`;
