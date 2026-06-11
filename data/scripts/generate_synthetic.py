import json
import os
import random

# Categories requiring training data
CATEGORIES = [
    "Action Required", "Deadline & Reminder", "Meeting & Schedule", 
    "Opportunity", "Financial", "Account & Security", 
    "Personal Communication", "Updates & Notifications", 
    "Marketing & Promotions", "Spam / Suspicious"
]

TEMPLATES = {
    "Action Required": [
        "Hi Team, please approve the attached document for the Q3 roadmap by tonight.",
        "Dear Jasmitha, we need your feedback on the candidate's technical interview notes."
    ],
    "Meeting & Schedule": [
        "Hi, are you free for a zoom sync on Wednesday at 10 AM to discuss the API?",
        "Dear Candidate, we would like to schedule a 30-minute introductory HR call."
    ],
    "Deadline & Reminder": [
        "Reminder: Registration for the hackathon closes tomorrow at midnight. Sign up now!",
        "Final warning: Your domain subscription will expire on June 20th. Renew today."
    ],
    "Opportunity": [
        "Hello Jasmitha, I saw your profile on GitHub and think you would be a great fit for our SWE role.",
        "We are pleased to offer you a scholarship for the summer research fellowship."
    ],
    "Financial": [
        "Please find attached invoice #4059 for your recent cloud subscription payment.",
        "Your salary for the month of May has been successfully processed and credited."
    ],
    "Account & Security": [
        "Your MailMind verification code is: 593821. It expires in 5 minutes.",
        "Security Alert: A new login was detected on your Chrome Browser from Windows OS."
    ]
}

def generate_synthetic_data(num_samples=100):
    samples = []
    for _ in range(num_samples):
        cat = random.choice(list(TEMPLATES.keys()))
        body = random.choice(TEMPLATES[cat])
        
        # Add random noise/text to body to simulate real emails
        body_noise = f"{body}\n\nBest regards,\nMailMind Team"
        
        samples.append({
            "subject": f"[{cat}] Notification",
            "body": body_noise,
            "category": cat,
            "subcategory": "General",
        })
        
    return samples

def main():
    os.makedirs("data/processed", exist_ok=True)
    os.makedirs("data/scripts", exist_ok=True)
    
    print("Generating synthetic training samples...")
    data = generate_synthetic_data(150)
    
    output_path = "data/processed/synthetic_train.json"
    with open(output_path, "w") as f:
        json.dump(data, f, indent=4)
        
    print(f"Generated {len(data)} synthetic samples at {output_path}")

if __name__ == "__main__":
    main()
