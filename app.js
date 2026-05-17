const API_URL = 'http://localhost:3000/api';
const STORAGE_KEY = 'offline_tickets';
const PENDING_KEY = 'pending_operations';

let allTickets = [];
let currentFilter = { status: 'all', priority: 'all' };
let isOnline = navigator.onLine;

const ticketsList = document.getElementById('ticketsList');
const statusFilter = document.getElementById('statusFilter');
const priorityFilter = document.getElementById('priorityFilter');
const onlineStatusDiv = document.getElementById('onlineStatus');
const syncBtn = document.getElementById('syncBtn');
const createModal = document.getElementById('createModal');
const viewModal = document.getElementById('viewModal');
const createForm = document.getElementById('createForm');

function saveToLocalStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allTickets));
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
        allTickets = JSON.parse(saved);
        return true;
    }
    return false;
}

function savePendingOperation(operation) {
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    pending.push(operation);
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

function getPendingOperations() {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
}

function clearPendingOperations() {
    localStorage.removeItem(PENDING_KEY);
}

async function fetchTicketsFromServer() {
    try {
        const response = await fetch(`${API_URL}/tickets`);
        if (!response.ok) throw new Error('Ошибка загрузки');
        return await response.json();
    } catch (error) {
        console.error('Ошибка загрузки с сервера:', error);
        return null;
    }
}

async function createTicketOnServer(ticket) {
    try {
        const response = await fetch(`${API_URL}/tickets`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ticket)
        });
        if (!response.ok) throw new Error('Ошибка создания');
        return await response.json();
    } catch (error) {
        console.error('Ошибка создания на сервере:', error);
        return null;
    }
}

async function updateTicketOnServer(id, updates) {
    try {
        const response = await fetch(`${API_URL}/tickets/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updates)
        });
        if (!response.ok) throw new Error('Ошибка обновления');
        return await response.json();
    } catch (error) {
        console.error('Ошибка обновления на сервере:', error);
        return null;
    }
}

async function deleteTicketOnServer(id) {
    try {
        const response = await fetch(`${API_URL}/tickets/${id}`, {
            method: 'DELETE'
        });
        if (!response.ok) throw new Error('Ошибка удаления');
        return true;
    } catch (error) {
        console.error('Ошибка удаления на сервере:', error);
        return false;
    }
}

async function syncWithServer() {
    if (!isOnline) {
        showNotification('Нет соединения с интернетом', 'error');
        return false;
    }
    
    syncBtn.disabled = true;
    syncBtn.textContent = 'Синхронизация...';
    
    try {
        const unsynced = allTickets.filter(t => !t.synced);
        
        if (unsynced.length === 0) {
            showNotification('Нет заявок для синхронизации', 'info');
            syncBtn.disabled = false;
            syncBtn.textContent = 'Синхронизация';
            return true;
        }
        
        const response = await fetch(`${API_URL}/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tickets: unsynced })
        });
        
        if (!response.ok) throw new Error('Ошибка синхронизации');
        
        allTickets = allTickets.map(t => ({ ...t, synced: true }));
        saveToLocalStorage();
        
        showNotification(`Синхронизировано ${unsynced.length} заявок`, 'success');
        
        await loadTickets();
        
    } catch (error) {
        console.error('Ошибка синхронизации:', error);
        showNotification('Ошибка синхронизации', 'error');
    } finally {
        syncBtn.disabled = false;
        syncBtn.textContent = 'Синхронизация';
    }
}

async function loadTickets() {
    if (isOnline) {
        const serverTickets = await fetchTicketsFromServer();
        if (serverTickets) {
            const localUnsynced = allTickets.filter(t => !t.synced);
            allTickets = [...serverTickets, ...localUnsynced];
            saveToLocalStorage();
        } else {
            if (!loadFromLocalStorage()) {
                allTickets = [];
            }
        }
    } else {
        if (!loadFromLocalStorage()) {
            allTickets = [];
        }
    }
    
    renderTickets();
}

async function createTicket(ticketData) {
    const newTicket = {
        id: Date.now().toString(),
        ...ticketData,
        status: 'new',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        synced: false
    };
    
    allTickets.unshift(newTicket);
    saveToLocalStorage();
    
    if (isOnline) {
        const serverTicket = await createTicketOnServer(ticketData);
        if (serverTicket) {
            const index = allTickets.findIndex(t => t.id === newTicket.id);
            allTickets[index] = { ...serverTicket, synced: true };
            saveToLocalStorage();
        }
    }
    
    renderTickets();
    showNotification('Заявка создана', 'success');
}

async function updateTicket(id, updates) {
    const index = allTickets.findIndex(t => t.id === id);
    if (index === -1) return;
    
    allTickets[index] = {
        ...allTickets[index],
        ...updates,
        updatedAt: new Date().toISOString(),
        synced: false
    };
    saveToLocalStorage();
    
    if (isOnline) {
        const serverTicket = await updateTicketOnServer(id, updates);
        if (serverTicket) {
            allTickets[index] = { ...serverTicket, synced: true };
            saveToLocalStorage();
        }
    }
    
    renderTickets();
    showNotification('Заявка обновлена', 'success');
}

async function deleteTicket(id) {
    if (!confirm('Удалить заявку?')) return;
    
    allTickets = allTickets.filter(t => t.id !== id);
    saveToLocalStorage();
    
    if (isOnline) {
        await deleteTicketOnServer(id);
    }
    
    renderTickets();
    showNotification('Заявка удалена', 'success');
    viewModal.style.display = 'none';
}

function renderTickets() {
    let filtered = [...allTickets];

    if (currentFilter.status !== 'all') {
        filtered = filtered.filter(t => t.status === currentFilter.status);
    }
   
    if (currentFilter.priority !== 'all') {
        filtered = filtered.filter(t => t.priority === currentFilter.priority);
    }
    
    filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    if (filtered.length === 0) {
        ticketsList.innerHTML = '<div class="empty">Нет заявок</div>';
        return;
    }
    
    ticketsList.innerHTML = filtered.map(ticket => `
        <div class="ticket-card" onclick="viewTicket('${ticket.id}')">
            <div class="ticket-header">
                <div class="ticket-title">${escapeHtml(ticket.title)}</div>
                <div class="ticket-priority priority-${ticket.priority}">
                    ${getPriorityText(ticket.priority)}
                </div>
            </div>
            <div class="ticket-description">${escapeHtml(ticket.description.substring(0, 100))}${ticket.description.length > 100 ? '...' : ''}</div>
            <div class="ticket-meta">
                <span class="ticket-status status-${ticket.status}">${getStatusText(ticket.status)}</span>
                <span>${new Date(ticket.createdAt).toLocaleDateString('ru-RU')}</span>
                ${!ticket.synced ? '<span class="ticket-sync-badge">Офлайн</span>' : ''}
            </div>
        </div>
    `).join('');
}

function viewTicket(id) {
    const ticket = allTickets.find(t => t.id === id);
    if (!ticket) return;
    
    document.getElementById('viewTitle').textContent = ticket.title;
    document.getElementById('viewContent').innerHTML = `
        <div class="view-description">
            <strong>Описание:</strong><br>
            ${escapeHtml(ticket.description)}
        </div>
        <div class="view-meta">
            <div><strong>ID:</strong> ${ticket.id}</div>
            <div><strong>Создана:</strong> ${new Date(ticket.createdAt).toLocaleString('ru-RU')}</div>
            <div><strong>Обновлена:</strong> ${new Date(ticket.updatedAt).toLocaleString('ru-RU')}</div>
            <div><strong>Приоритет:</strong> ${getPriorityText(ticket.priority)}</div>
            <div><strong>Статус:</strong> ${getStatusText(ticket.status)}</div>
            ${!ticket.synced ? '<div><strong>Статус синхронизации:</strong> Не синхронизировано</div>' : ''}
        </div>
    `;
    
    const editStatus = document.getElementById('editStatus');
    editStatus.value = ticket.status;
    
    const updateBtn = document.getElementById('updateTicketBtn');
    const deleteBtn = document.getElementById('deleteTicketBtn');
    
    const newUpdateBtn = updateBtn.cloneNode(true);
    updateBtn.parentNode.replaceChild(newUpdateBtn, updateBtn);
    
    const newDeleteBtn = deleteBtn.cloneNode(true);
    deleteBtn.parentNode.replaceChild(newDeleteBtn, deleteBtn);
    
    newUpdateBtn.onclick = () => {
        updateTicket(id, { status: editStatus.value });
        viewModal.style.display = 'none';
    };
    
    newDeleteBtn.onclick = () => deleteTicket(id);
    
    viewModal.style.display = 'flex';
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function getPriorityText(priority) {
    const map = { low: 'Низкий', medium: 'Средний', high: 'Высокий' };
    return map[priority] || priority;
}

function getStatusText(status) {
    const map = { new: 'Новая', in_progress: 'В работе', completed: 'Завершена' };
    return map[status] || status;
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        padding: 12px 20px;
        background: ${type === 'success' ? '#4caf50' : type === 'error' ? '#f44336' : '#2196f3'};
        color: white;
        border-radius: 8px;
        z-index: 2000;
        animation: slideIn 0.3s ease;
    `;
    document.body.appendChild(notification);
    setTimeout(() => notification.remove(), 3000);
}

function updateOnlineStatus() {
    isOnline = navigator.onLine;
    
    if (isOnline) {
        onlineStatusDiv.className = 'status online';
        onlineStatusDiv.innerHTML = '<span class="status-dot"></span><span>Онлайн</span>';
        syncBtn.disabled = false;
        syncBtn.textContent = 'Синхронизация';
        
        setTimeout(() => syncWithServer(), 1000);
    } else {
        onlineStatusDiv.className = 'status offline';
        onlineStatusDiv.innerHTML = '<span class="status-dot"></span><span>Офлайн</span>';
        syncBtn.disabled = true;
        syncBtn.textContent = 'Нет сети';
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    updateOnlineStatus();
    
    await loadTickets();
    
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    
    statusFilter.addEventListener('change', (e) => {
        currentFilter.status = e.target.value;
        renderTickets();
    });
    
    priorityFilter.addEventListener('change', (e) => {
        currentFilter.priority = e.target.value;
        renderTickets();
    });
    
    syncBtn.addEventListener('click', syncWithServer);
   
    document.getElementById('showCreateBtn').onclick = () => {
        createModal.style.display = 'flex';
    };
    
    document.querySelector('.close-btn').onclick = () => {
        createModal.style.display = 'none';
    };
    
    document.querySelector('.close-view-btn').onclick = () => {
        viewModal.style.display = 'none';
    };
    
    createForm.onsubmit = async (e) => {
        e.preventDefault();
        const title = document.getElementById('ticketTitle').value;
        const description = document.getElementById('ticketDesc').value;
        const priority = document.getElementById('ticketPriority').value;
        
        await createTicket({ title, description, priority });
        
        createForm.reset();
        createModal.style.display = 'none';
    };
   
    window.onclick = (e) => {
        if (e.target === createModal) createModal.style.display = 'none';
        if (e.target === viewModal) viewModal.style.display = 'none';
    };
});

window.viewTicket = viewTicket;