const fs = require('fs/promises');
const path = require('path');

/****
 * To Run this code use this:
 * node .\get-top-reddit-posts.js [subreddit] [limit]
 * Example:
 * node .\get-top-reddit-posts.js Philippines 700
 * 
 * Check if it passes:
 * node --check .\get-top-reddit-posts.js
 * 
 * 
 */


const settings = {
    includeEmojis: false,
    uniqueOnly: false,
    subreddit: 'news'
};

function normalizeSubredditInput(value) {
    if (value === null || value === undefined) {
        return null;
    }

    const input = String(value).trim();
    if (!input) {
        return null;
    }

    return input.replace(/^r\//i, '').replace(/^\/+|\/+$/g, '');
}

function normalizeText(value) {
    if (value === null || value === undefined) {
        return value;
    }

    const text = String(value);
    if (settings.includeEmojis) {
        return text;
    }

    return text
        .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function shuffleArray(array) {
  // Create a copy to avoid modifying the original array if needed
  const shuffledArray = [...array];
  let currentIndex = shuffledArray.length;
  let randomIndex;

  // While there remain elements to shuffle...
  while (currentIndex !== 0) {
    // Pick a remaining element...
    randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;

    // And swap it with the current element.
    [shuffledArray[currentIndex], shuffledArray[randomIndex]] = [
      shuffledArray[randomIndex],
      shuffledArray[currentIndex],
    ];
  }

  return shuffledArray;
}

async function getTopPopularPosts(limit = 501, subredditInput = settings.subreddit) {
    const userAgent = 'node:reddit-popular-fetcher:v1.0 (by /u/example)';
    const subredditName = normalizeSubredditInput(subredditInput);

    if (!subredditName) {
        throw new Error('Subreddit is required. Example: Philippines or r/Philippines');
    }

    const subredditLabel = `r/${subredditName}`;
    const safeSubredditForFilename = subredditName
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

    const posts = [];
    const seenIds = new Set();

    const sources = [
        { listing: 'top', t: 'all' },
        { listing: 'top', t: 'year' },
        { listing: 'top', t: 'month' },
        { listing: 'top', t: 'week' },
        { listing: 'hot' },
        { listing: 'new' },
        { listing: 'rising' }
    ];

    for (const source of sources) {
        let after = null;

        while (posts.length < limit) {
            const remaining = limit - posts.length;
            const pageSize = Math.min(remaining, 100);
            const afterQuery = after ? `&after=${encodeURIComponent(after)}` : '';
            const timeQuery = source.t ? `&t=${source.t}` : '';
            const url = `https://www.reddit.com/r/${encodeURIComponent(subredditName)}/${source.listing}.json?limit=${pageSize}${timeQuery}${afterQuery}`;

            const response = await fetch(url, {
                headers: {
                    'User-Agent': userAgent
                }
            });

            if (!response.ok) {
                throw new Error(`Request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            const pagePosts = data?.data?.children?.map((child) => child.data) ?? [];

            if (pagePosts.length === 0) {
                break;
            }

            for (const post of pagePosts) {
                const postId = post?.id ?? null;

                if (settings.uniqueOnly && postId && seenIds.has(postId)) {
                    continue;
                }

                posts.push(post);

                if (postId) {
                    seenIds.add(postId);
                }

                if (posts.length >= limit) {
                    break;
                }
            }

            after = data?.data?.after ?? null;

            if (!after) {
                break;
            }

            await new Promise((resolve) => setTimeout(resolve, 750));
        }

        if (posts.length >= limit) {
            break;
        }
    }

    if (posts.length === 0) {
        console.log('No posts found.');
        return;
    }

    const finalPosts = posts.slice(0, limit);
    const outputDir = path.join(__dirname, 'output-data');
    const outputTxtFile = path.join(outputDir, `reddit-${safeSubredditForFilename}-results-${limit}.txt`);
    const outputJsonFile = path.join(outputDir, `reddit-${safeSubredditForFilename}-results-${limit}.json`);

    const lines = [];
    lines.push(`Fetched ${finalPosts.length} post(s) from ${subredditLabel}.`);
    lines.push('');

    finalPosts.forEach((post, index) => {
        const rank = `${index + 1}.`;
        const title = normalizeText(post.title ?? '(no title)');
        const subreddit = normalizeText(post.subreddit_name_prefixed ?? 'r/unknown');
        const upvotes = post.ups ?? 0;
        const comments = post.num_comments ?? 0;
        const permalink = `https://www.reddit.com${post.permalink ?? ''}`;

        lines.push(`${rank} ${title}`);
        lines.push(`Subreddit: ${subreddit}`);
        lines.push(`Upvotes: ${upvotes}`);
        lines.push(`Comments: ${comments}`);
        lines.push(`Link: ${permalink}`);
        lines.push('');
    });

    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(outputTxtFile, lines.join('\n'), 'utf8');

    const jsonPayload = {
        subreddit: subredditLabel,
        requestedLimit: limit,
        fetchedAt: new Date().toISOString(),
        count: finalPosts.length,
        uniqueOnly: settings.uniqueOnly,
        sources,
        posts: finalPosts.map((post, index) => ({
            rank: index + 1,
            id: post.id ?? null,
            title: normalizeText(post.title ?? null),
            subreddit: normalizeText(post.subreddit_name_prefixed ?? 'r/unknown'),
            upvotes: post.ups ?? 0,
            comments: post.num_comments ?? 0,
            permalink: `https://www.reddit.com${post.permalink ?? ''}`,
            author: normalizeText(post.author ?? null),
            createdUtc: post.created_utc ?? null,
            url: post.url ?? null
        }))
    };

    jsonPayload.posts = shuffleArray(jsonPayload.posts);
    await fs.writeFile(outputJsonFile, JSON.stringify(jsonPayload, null, 2), 'utf8');

    console.log(`Fetched ${finalPosts.length} post(s) from ${subredditLabel}.`);
    console.log(`Include emojis: ${settings.includeEmojis}`);
    console.log(`Saved TXT to: ${outputTxtFile}`);
    console.log(`Saved JSON to: ${outputJsonFile}`);
}

// --- MAIN FUNCTION ---

const subredditArg = process.argv[2] ?? settings.subreddit;
const parsedLimit = Number.parseInt(process.argv[3] ?? '700', 10);
const limitArg = Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : 700;

getTopPopularPosts(limitArg, subredditArg).catch((error) => {
    console.error('Error fetching Reddit posts:', error.message);
    process.exitCode = 1;
});
