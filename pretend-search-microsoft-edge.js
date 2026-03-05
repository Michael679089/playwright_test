const { chromium } = require('@playwright/test');

async function getTopPopularPosts(limit = 100) {
    const browser = await chromium.launch({
        channel: 'msedge',
        headless: false
    });

    const context = await browser.newContext({
        userAgent: 'node:reddit-popular-fetcher:v1.0 (by /u/example)'
    });

    const page = await context.newPage();
    await page.goto('https://www.reddit.com/r/Philippines/top/?t=all', { waitUntil: 'domcontentloaded' });

    const posts = [];
    let after = null;

    try {
        while (posts.length < limit) {
            const remaining = limit - posts.length;
            const pageSize = Math.min(remaining, 100);
            const afterQuery = after ? `&after=${encodeURIComponent(after)}` : '';
            const url = `https://www.reddit.com/r/Philippines/top.json?limit=${pageSize}&t=all${afterQuery}`;

            const response = await context.request.get(url);

            if (!response.ok()) {
                throw new Error(`Request failed: ${response.status()} ${response.statusText()}`);
            }

            const data = await response.json();
            const pagePosts = data?.data?.children?.map((child) => child.data) ?? [];

            if (pagePosts.length === 0) {
                break;
            }

            posts.push(...pagePosts);
            after = data?.data?.after ?? null;

            if (!after) {
                break;
            }
        }

        if (posts.length === 0) {
            console.log('No posts found.');
            return;
        }

        const finalPosts = posts.slice(0, limit);
        console.log(`Fetched ${finalPosts.length} post(s) from r/Philippines.`);
        console.log('');

        finalPosts.forEach((post, index) => {
            const rank = `${index + 1}.`;
            const title = post.title ?? '(no title)';
            const subreddit = post.subreddit_name_prefixed ?? 'r/unknown';
            const upvotes = post.ups ?? 0;
            const comments = post.num_comments ?? 0;
            const permalink = `https://www.reddit.com${post.permalink ?? ''}`;

            console.log(`${rank} ${title}`);
            console.log(`   Subreddit: ${subreddit} | Upvotes: ${upvotes} | Comments: ${comments}`);
            console.log(`   Link: ${permalink}`);
            console.log('');
        });
    } finally {
        await browser.close();
    }
}

getTopPopularPosts(100).catch((error) => {
    console.error('Error fetching Reddit posts:', error.message);
    process.exitCode = 1;
});
